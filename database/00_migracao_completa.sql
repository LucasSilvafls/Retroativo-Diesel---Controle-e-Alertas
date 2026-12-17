-- ====================================================================
-- SISTEMA RETROATIVO AUTOMÁTICO - MIGRAÇÃO COMPLETA (SUPABASE)
-- Consolidação: Schemas, RLS, Views Analíticas, Funções e Seeds Oficiais
-- ====================================================================

-- ####################################################################
-- PARTE 1: EXTENSÕES E TABELAS NATIVAS
-- ####################################################################

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Perfis de Usuário (Integrado com Supabase Auth)
CREATE TABLE IF NOT EXISTS public.perfis_usuario (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    nome VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    cargo VARCHAR(100),
    perfil VARCHAR(20) NOT NULL DEFAULT 'ANALISTA' CHECK (perfil IN ('ANALISTA', 'GESTOR', 'ADMIN')),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Clientes
CREATE TABLE IF NOT EXISTS public.clientes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    razao_social VARCHAR(255) NOT NULL,
    nome_fantasia VARCHAR(255) NOT NULL,
    cnpj VARCHAR(20) UNIQUE NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Contratos
CREATE TABLE IF NOT EXISTS public.contratos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cliente_id UUID NOT NULL REFERENCES public.clientes(id) ON DELETE RESTRICT,
    codigo_contrato VARCHAR(100) NOT NULL UNIQUE,
    objeto TEXT NOT NULL,
    estado_anp VARCHAR(2) NOT NULL DEFAULT 'MS',
    produto_anp VARCHAR(50) NOT NULL DEFAULT 'OLEO DIESEL S10',
    peso_diesel NUMERIC(8, 4) NOT NULL DEFAULT 0.3702,
    tipo_gatilho VARCHAR(20) NOT NULL DEFAULT 'BRUTO' CHECK (tipo_gatilho IN ('BRUTO', 'PONDERADO')),
    percentual_gatilho NUMERIC(6, 4) NOT NULL DEFAULT 8.0000,
    preco_base_p0 NUMERIC(10, 4) NOT NULL,
    data_base_p0 DATE NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Serviços do Contrato (Tarifas Unitárias por Km)
CREATE TABLE IF NOT EXISTS public.servicos_contrato (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contrato_id UUID NOT NULL REFERENCES public.contratos(id) ON DELETE CASCADE,
    nome_servico VARCHAR(100) NOT NULL,
    unidade_medida VARCHAR(20) NOT NULL DEFAULT 'Km',
    tarifa_vigente NUMERIC(12, 4) NOT NULL,
    vigencia_inicio DATE NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uk_contrato_servico UNIQUE (contrato_id, nome_servico)
);

-- Série Histórica Oficial ANP (Diesel S-10 MS)
CREATE TABLE IF NOT EXISTS public.historico_anp (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    data_inicio_semana DATE NOT NULL,
    data_fim_semana DATE NOT NULL,
    estado VARCHAR(50) NOT NULL DEFAULT 'MATO GROSSO DO SUL',
    produto VARCHAR(50) NOT NULL DEFAULT 'OLEO DIESEL S10',
    preco_medio_revenda NUMERIC(10, 4) NOT NULL,
    preco_minimo NUMERIC(10, 4),
    preco_maximo NUMERIC(10, 4),
    postos_pesquisados INTEGER,
    fonte_url TEXT,
    hash_extracao VARCHAR(64) UNIQUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uk_semana_estado_produto UNIQUE (data_inicio_semana, estado, produto)
);

CREATE INDEX IF NOT EXISTS idx_anp_semana_produto ON public.historico_anp(data_fim_semana DESC, produto, estado);
CREATE INDEX IF NOT EXISTS idx_contratos_cliente ON public.contratos(cliente_id);
CREATE INDEX IF NOT EXISTS idx_servicos_contrato ON public.servicos_contrato(contrato_id);

-- Histórico de Reajustes e Homologações
CREATE TABLE IF NOT EXISTS public.historico_reajustes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contrato_id UUID NOT NULL REFERENCES public.contratos(id) ON DELETE RESTRICT,
    p0_anterior NUMERIC(10, 4) NOT NULL,
    p1_homologado NUMERIC(10, 4) NOT NULL,
    variacao_diesel_perc NUMERIC(8, 4) NOT NULL,
    impacto_tarifa_perc NUMERIC(8, 4) NOT NULL,
    fator_multiplicador NUMERIC(8, 4) NOT NULL,
    data_corte_anp DATE NOT NULL,
    data_vigencia_nova DATE NOT NULL,
    aprovado_por_usuario_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    observacoes TEXT,
    homologado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ####################################################################
-- PARTE 2: SEGURANÇA E POLÍTICAS RLS (ROW LEVEL SECURITY)
-- ####################################################################

ALTER TABLE public.perfis_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contratos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.servicos_contrato ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historico_anp ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historico_reajustes ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS VARCHAR
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
    v_role VARCHAR;
BEGIN
    IF (COALESCE(auth.jwt()->>'role', '') = 'service_role') THEN
        RETURN 'ADMIN';
    END IF;

    SELECT perfil INTO v_role
    FROM public.perfis_usuario
    WHERE id = auth.uid();

    RETURN COALESCE(v_role, 'ANALISTA');
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_novo_usuario()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    INSERT INTO public.perfis_usuario (id, nome, email, perfil)
    VALUES (
        NEW.id,
        LEFT(COALESCE(NEW.raw_user_meta_data->>'nome', split_part(NEW.email, '@', 1)), 255),
        NEW.email,
        'ANALISTA'
    )
    ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_on_auth_user_created ON auth.users;
CREATE TRIGGER tr_on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_novo_usuario();

CREATE OR REPLACE FUNCTION public.prevent_role_self_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF (NEW.perfil IS DISTINCT FROM OLD.perfil) AND (public.get_current_user_role() <> 'ADMIN') THEN
        RAISE EXCEPTION 'Acesso negado: apenas administradores podem alterar o perfil de acesso.';
    END IF;
    IF (NEW.email IS DISTINCT FROM OLD.email) AND (public.get_current_user_role() <> 'ADMIN') THEN
        RAISE EXCEPTION 'Acesso negado: alteração direta de e-mail não permitida.';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_prevent_role_self_escalation ON public.perfis_usuario;
CREATE TRIGGER tr_prevent_role_self_escalation
    BEFORE UPDATE ON public.perfis_usuario
    FOR EACH ROW EXECUTE FUNCTION public.prevent_role_self_escalation();

-- Políticas RLS
DROP POLICY IF EXISTS "Perfis: leitura por autenticados" ON public.perfis_usuario;
CREATE POLICY "Perfis: leitura propria ou gestor/admin" ON public.perfis_usuario FOR SELECT TO authenticated
USING (auth.uid() = id OR public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

DROP POLICY IF EXISTS "Perfis: auto-atualização ou admin" ON public.perfis_usuario;
CREATE POLICY "Perfis: auto-atualização sem mudar perfil ou admin" ON public.perfis_usuario FOR UPDATE TO authenticated
USING (auth.uid() = id OR public.get_current_user_role() = 'ADMIN')
WITH CHECK (
    public.get_current_user_role() = 'ADMIN'
    OR (
        auth.uid() = id
        AND perfil = (SELECT pu.perfil FROM public.perfis_usuario pu WHERE pu.id = auth.uid())
    )
);

DROP POLICY IF EXISTS "Clientes: leitura para autenticados" ON public.clientes;
CREATE POLICY "Clientes: leitura para autenticados" ON public.clientes FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Clientes: modificação restrita a Gestor/Admin" ON public.clientes;
CREATE POLICY "Clientes: modificação restrita a Gestor/Admin" ON public.clientes FOR ALL TO authenticated
USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'))
WITH CHECK (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

DROP POLICY IF EXISTS "Contratos: leitura para autenticados" ON public.contratos;
CREATE POLICY "Contratos: leitura para autenticados" ON public.contratos FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Contratos: modificação restrita a Gestor/Admin" ON public.contratos;
CREATE POLICY "Contratos: modificação restrita a Gestor/Admin" ON public.contratos FOR ALL TO authenticated
USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'))
WITH CHECK (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

DROP POLICY IF EXISTS "Serviços: leitura para autenticados" ON public.servicos_contrato;
CREATE POLICY "Serviços: leitura para autenticados" ON public.servicos_contrato FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Serviços: modificação restrita a Gestor/Admin" ON public.servicos_contrato;
CREATE POLICY "Serviços: modificação restrita a Gestor/Admin" ON public.servicos_contrato FOR ALL TO authenticated
USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'))
WITH CHECK (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

DROP POLICY IF EXISTS "ANP: leitura pública para autenticados" ON public.historico_anp;
DROP POLICY IF EXISTS "ANP: leitura pública oficial" ON public.historico_anp;
CREATE POLICY "ANP: leitura pública oficial" ON public.historico_anp FOR SELECT TO anon, authenticated USING (TRUE);

DROP POLICY IF EXISTS "ANP: inserção e atualização permitida" ON public.historico_anp;
DROP POLICY IF EXISTS "ANP: escrita restrita a Admin" ON public.historico_anp;
CREATE POLICY "ANP: escrita restrita a Admin" ON public.historico_anp FOR ALL TO authenticated
USING (public.get_current_user_role() = 'ADMIN')
WITH CHECK (public.get_current_user_role() = 'ADMIN');

DROP POLICY IF EXISTS "Reajustes: leitura para autenticados" ON public.historico_reajustes;
CREATE POLICY "Reajustes: leitura para autenticados" ON public.historico_reajustes FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Reajustes: homologação restrita a Gestor/Admin" ON public.historico_reajustes;
CREATE POLICY "Reajustes: homologação restrita a Gestor/Admin" ON public.historico_reajustes FOR INSERT TO authenticated
WITH CHECK (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

-- ####################################################################
-- PARTE 3: TRIGGERS, VIEWS ANALÍTICAS E PROCEDURES ATÔMICAS
-- ####################################################################

CREATE OR REPLACE FUNCTION public.set_atualizado_em()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    NEW.atualizado_em = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_contratos_atualizado_em ON public.contratos;
CREATE TRIGGER tr_contratos_atualizado_em
    BEFORE UPDATE ON public.contratos
    FOR EACH ROW EXECUTE FUNCTION public.set_atualizado_em();

DROP TRIGGER IF EXISTS tr_perfis_atualizado_em ON public.perfis_usuario;
CREATE TRIGGER tr_perfis_atualizado_em
    BEFORE UPDATE ON public.perfis_usuario
    FOR EACH ROW EXECUTE FUNCTION public.set_atualizado_em();

ALTER TABLE public.contratos
ADD COLUMN IF NOT EXISTS municipio_anp VARCHAR(100) DEFAULT 'MATO GROSSO DO SUL (ESTADO)';

ALTER TABLE public.historico_anp
ADD COLUMN IF NOT EXISTS municipio VARCHAR(100) DEFAULT 'MATO GROSSO DO SUL (ESTADO)';

-- View do Painel de Monitoramento de Gatilhos em Tempo Real
CREATE OR REPLACE VIEW public.vw_painel_gatilhos
WITH (security_invoker = true)
AS
WITH ultima_anp AS (
    SELECT DISTINCT ON (
        estado,
        COALESCE(NULLIF(municipio, ''), 'MATO GROSSO DO SUL (ESTADO)'),
        produto
    )
        estado,
        COALESCE(NULLIF(municipio, ''), 'MATO GROSSO DO SUL (ESTADO)') AS municipio_norm,
        produto,
        data_inicio_semana,
        data_fim_semana,
        preco_medio_revenda,
        criado_em
    FROM public.historico_anp
    ORDER BY
        estado,
        COALESCE(NULLIF(municipio, ''), 'MATO GROSSO DO SUL (ESTADO)'),
        produto,
        data_fim_semana DESC,
        criado_em DESC
)
SELECT
    c.id AS contrato_id,
    c.codigo_contrato,
    c.objeto,
    cl.id AS cliente_id,
    cl.nome_fantasia AS cliente_nome,
    cl.razao_social AS cliente_razao_social,
    c.estado_anp,
    COALESCE(c.municipio_anp, 'MATO GROSSO DO SUL (ESTADO)') AS municipio_anp,
    c.produto_anp,
    c.peso_diesel,
    c.tipo_gatilho,
    c.percentual_gatilho,
    c.preco_base_p0,
    c.data_base_p0,
    COALESCE(anp.preco_medio_revenda, c.preco_base_p0) AS preco_atual_p1,
    anp.data_inicio_semana AS semana_anp_inicio,
    anp.data_fim_semana AS semana_anp_fim,
    ROUND(
        CASE
            WHEN c.preco_base_p0 > 0 THEN ((COALESCE(anp.preco_medio_revenda, c.preco_base_p0) - c.preco_base_p0) / c.preco_base_p0) * 100
            ELSE 0
        END,
        4
    ) AS variacao_diesel_bruta_perc,
    ROUND(
        CASE
            WHEN c.preco_base_p0 > 0 THEN (((COALESCE(anp.preco_medio_revenda, c.preco_base_p0) - c.preco_base_p0) / c.preco_base_p0) * 100) * c.peso_diesel
            ELSE 0
        END,
        4
    ) AS impacto_ponderado_perc,
    ROUND(
        1 + (
            CASE
                WHEN c.preco_base_p0 > 0 THEN ((((COALESCE(anp.preco_medio_revenda, c.preco_base_p0) - c.preco_base_p0) / c.preco_base_p0) * 100) * c.peso_diesel) / 100
                ELSE 0
            END
        ),
        4
    ) AS fator_atualizacao_sugerido,
    CASE
        WHEN c.tipo_gatilho = 'BRUTO' THEN
            ROUND(((COALESCE(anp.preco_medio_revenda, c.preco_base_p0) - c.preco_base_p0) / c.preco_base_p0) * 100, 4) >= c.percentual_gatilho
        ELSE
            ROUND((((COALESCE(anp.preco_medio_revenda, c.preco_base_p0) - c.preco_base_p0) / c.preco_base_p0) * 100) * c.peso_diesel, 4) >= c.percentual_gatilho
    END AS gatilho_disparado,
    CASE
        WHEN (
            (c.tipo_gatilho = 'BRUTO' AND ROUND(((COALESCE(anp.preco_medio_revenda, c.preco_base_p0) - c.preco_base_p0) / c.preco_base_p0) * 100, 4) >= c.percentual_gatilho)
            OR
            (c.tipo_gatilho = 'PONDERADO' AND ROUND((((COALESCE(anp.preco_medio_revenda, c.preco_base_p0) - c.preco_base_p0) / c.preco_base_p0) * 100) * c.peso_diesel, 4) >= c.percentual_gatilho)
        ) THEN 'APTO_REAJUSTE'
        WHEN ROUND(((COALESCE(anp.preco_medio_revenda, c.preco_base_p0) - c.preco_base_p0) / c.preco_base_p0) * 100, 4) <= -c.percentual_gatilho THEN 'REVISAO_PARA_BAIXO'
        ELSE 'MONITORAMENTO_NORMAL'
    END AS status_gatilho,
    c.ativo,
    c.atualizado_em
FROM public.contratos c
JOIN public.clientes cl ON cl.id = c.cliente_id
LEFT JOIN ultima_anp anp
    ON (anp.estado = c.estado_anp OR (c.estado_anp = 'MS' AND anp.estado = 'MATO GROSSO DO SUL'))
   AND anp.municipio_norm = COALESCE(NULLIF(c.municipio_anp, ''), 'MATO GROSSO DO SUL (ESTADO)')
   AND anp.produto = c.produto_anp
WHERE c.ativo = TRUE;

REVOKE ALL ON public.vw_painel_gatilhos FROM anon;

-- View Histórico Detalhado de Reajustes
CREATE OR REPLACE VIEW public.vw_historico_reajustes_detalhado
WITH (security_invoker = true)
AS
SELECT
    hr.id AS reajuste_id,
    c.id AS contrato_id,
    c.codigo_contrato,
    cl.nome_fantasia AS cliente_nome,
    hr.p0_anterior,
    hr.p1_homologado,
    hr.variacao_diesel_perc,
    hr.impacto_tarifa_perc,
    hr.fator_multiplicador,
    hr.data_corte_anp,
    hr.data_vigencia_nova,
    hr.aprovado_por_usuario_id,
    pu.nome AS aprovado_por_nome,
    pu.email AS aprovado_por_email,
    hr.observacoes,
    hr.homologado_em
FROM public.historico_reajustes hr
JOIN public.contratos c ON c.id = hr.contrato_id
JOIN public.clientes cl ON cl.id = c.cliente_id
LEFT JOIN public.perfis_usuario pu ON pu.id = hr.aprovado_por_usuario_id
ORDER BY hr.homologado_em DESC;

REVOKE ALL ON public.vw_historico_reajustes_detalhado FROM anon;

-- Função Transacional de Homologação de Reajuste
CREATE OR REPLACE FUNCTION public.fn_homologar_reajuste(
    p_contrato_id UUID,
    p_p1_homologado NUMERIC,
    p_data_corte_anp DATE,
    p_data_vigencia_nova DATE,
    p_observacoes TEXT DEFAULT NULL,
    p_fator_multiplicador_customizado NUMERIC DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_contrato RECORD;
    v_p0 NUMERIC;
    v_peso NUMERIC;
    v_var_bruta NUMERIC;
    v_impacto NUMERIC;
    v_fator NUMERIC;
    v_reajuste_id UUID;
    v_servicos_atualizados INTEGER := 0;
BEGIN
    IF public.get_current_user_role() NOT IN ('GESTOR', 'ADMIN') THEN
        RAISE EXCEPTION 'Acesso negado: apenas usuários com perfil GESTOR ou ADMIN podem homologar reajustes.';
    END IF;

    IF p_p1_homologado IS NULL OR p_p1_homologado <= 0 OR p_p1_homologado > 50 THEN
        RAISE EXCEPTION 'Preço P1 homologado fora dos limites válidos (0 < P1 <= 50): %', p_p1_homologado;
    END IF;

    IF p_fator_multiplicador_customizado IS NOT NULL
       AND (p_fator_multiplicador_customizado <= 0.5 OR p_fator_multiplicador_customizado > 3.0) THEN
        RAISE EXCEPTION 'Fator multiplicador customizado fora dos limites seguros (0.5 < fator <= 3.0): %', p_fator_multiplicador_customizado;
    END IF;

    SELECT * INTO v_contrato
    FROM public.contratos
    WHERE id = p_contrato_id AND ativo = TRUE
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Contrato não encontrado ou inativo (ID: %)', p_contrato_id;
    END IF;

    PERFORM 1
    FROM public.servicos_contrato
    WHERE contrato_id = p_contrato_id
    FOR UPDATE;

    v_p0 := v_contrato.preco_base_p0;
    v_peso := v_contrato.peso_diesel;

    IF v_p0 <= 0 THEN
        RAISE EXCEPTION 'Preço base P0 do contrato está inválido: %', v_p0;
    END IF;

    v_var_bruta := ROUND(((p_p1_homologado - v_p0) / v_p0) * 100, 4);
    v_impacto := ROUND(v_var_bruta * v_peso, 4);

    IF p_fator_multiplicador_customizado IS NOT NULL THEN
        v_fator := ROUND(p_fator_multiplicador_customizado, 4);
    ELSE
        v_fator := ROUND(1 + (v_impacto / 100), 4);
    END IF;

    INSERT INTO public.historico_reajustes (
        contrato_id,
        p0_anterior,
        p1_homologado,
        variacao_diesel_perc,
        impacto_tarifa_perc,
        fator_multiplicador,
        data_corte_anp,
        data_vigencia_nova,
        aprovado_por_usuario_id,
        observacoes
    ) VALUES (
        p_contrato_id,
        v_p0,
        p_p1_homologado,
        v_var_bruta,
        v_impacto,
        v_fator,
        p_data_corte_anp,
        p_data_vigencia_nova,
        auth.uid(),
        LEFT(p_observacoes, 2000)
    ) RETURNING id INTO v_reajuste_id;

    UPDATE public.servicos_contrato
    SET
        tarifa_vigente = ROUND(tarifa_vigente * v_fator, 2),
        vigencia_inicio = p_data_vigencia_nova
    WHERE contrato_id = p_contrato_id;

    GET DIAGNOSTICS v_servicos_atualizados = ROW_COUNT;

    UPDATE public.contratos
    SET
        preco_base_p0 = p_p1_homologado,
        data_base_p0 = p_data_corte_anp,
        atualizado_em = NOW()
    WHERE id = p_contrato_id;

    RETURN jsonb_build_object(
        'sucesso', TRUE,
        'reajuste_id', v_reajuste_id,
        'codigo_contrato', v_contrato.codigo_contrato,
        'p0_anterior', v_p0,
        'p1_novo_p0', p_p1_homologado,
        'fator_aplicado', v_fator,
        'variacao_diesel_perc', v_var_bruta,
        'impacto_tarifa_perc', v_impacto,
        'servicos_atualizados_qtd', v_servicos_atualizados,
        'nova_vigencia', p_data_vigencia_nova
    );
END;
$$;

-- ####################################################################
-- PARTE 4: SEEDS DE CLIENTE, CONTRATO E SÉRIE HISTÓRICA OFICIAL
-- ####################################################################

INSERT INTO public.clientes (id, razao_social, nome_fantasia, cnpj) 
VALUES ('c1111111-1111-1111-1111-111111111111', 'Eldorado Brasil Celulose S.A.', 'Eldorado Brasil', '07.401.649/0001-44')
ON CONFLICT (cnpj) DO UPDATE 
SET razao_social = EXCLUDED.razao_social, nome_fantasia = EXCLUDED.nome_fantasia;

INSERT INTO public.contratos (id, cliente_id, codigo_contrato, objeto, estado_anp, produto_anp, peso_diesel, tipo_gatilho, percentual_gatilho, preco_base_p0, data_base_p0)
VALUES (
    'd2222222-2222-2222-2222-222222222222',
    'c1111111-1111-1111-1111-111111111111',
    'CT-ELDORADO-CASSIANO-2025',
    'Transporte e Logística Florestal com Prancha e Plataforma',
    'MS',
    'OLEO DIESEL S10',
    0.3702,
    'BRUTO',
    8.0000,
    5.9600,
    '2025-06-30'
)
ON CONFLICT (codigo_contrato) DO UPDATE 
SET objeto = EXCLUDED.objeto, peso_diesel = EXCLUDED.peso_diesel, preco_base_p0 = EXCLUDED.preco_base_p0;

INSERT INTO public.servicos_contrato (contrato_id, nome_servico, unidade_medida, tarifa_vigente, vigencia_inicio)
VALUES 
    ('d2222222-2222-2222-2222-222222222222', 'Transporte Prancha', 'Km', 8.6200, '2025-06-30'),
    ('d2222222-2222-2222-2222-222222222222', 'Transporte Plataforma', 'Km', 6.1000, '2025-06-30')
ON CONFLICT (contrato_id, nome_servico) DO UPDATE
SET tarifa_vigente = EXCLUDED.tarifa_vigente, vigencia_inicio = EXCLUDED.vigencia_inicio;

-- Série Histórica Oficial ANP (MS / Diesel S-10)
INSERT INTO public.historico_anp (
    data_inicio_semana, data_fim_semana, estado, produto, preco_medio_revenda, preco_minimo, preco_maximo, postos_pesquisados, fonte_url, hash_extracao
) VALUES 
    ('2025-01-01', '2025-01-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 6.1700, 5.8300, 7.5700, 135, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2025_01'),
    ('2025-02-01', '2025-02-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 6.4400, 6.0900, 7.7800, 116, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2025_02'),
    ('2025-03-01', '2025-03-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 6.4400, 6.0900, 7.7800, 131, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2025_03'),
    ('2025-04-01', '2025-04-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 6.3200, 5.8900, 7.7700, 104, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2025_04'),
    ('2025-05-01', '2025-05-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 6.1300, 5.6900, 7.5600, 87, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2025_05'),
    ('2025-06-01', '2025-06-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 6.0300, 5.6700, 7.4400, 103, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2025_06'),
    ('2025-06-23', '2025-06-30', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 5.9600, 5.6500, 7.3000, 100, 'CONTRATO_BASE_ELDORADO_P0', 'SEED_MS_S10_2025_P0'),
    ('2025-07-01', '2025-07-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 5.9900, 5.6800, 7.3800, 107, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2025_07'),
    ('2025-08-01', '2025-08-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 6.0500, 5.6800, 7.3400, 84, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2025_08'),
    ('2025-09-01', '2025-09-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 6.0500, 5.6800, 7.3800, 90, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2025_09'),
    ('2025-10-01', '2025-10-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 6.0100, 5.6800, 7.2700, 67, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2025_10'),
    ('2025-11-01', '2025-11-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 6.0400, 5.6800, 7.2700, 70, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2025_11'),
    ('2025-12-01', '2025-12-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 6.0400, 5.6800, 7.2700, 99, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2025_12'),
    ('2026-01-01', '2026-01-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 6.0800, 5.7400, 6.8900, 89, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2026_01'),
    ('2026-02-01', '2026-02-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 6.1100, 5.7800, 7.2700, 93, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2026_02'),
    ('2026-03-01', '2026-03-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 6.8500, 5.7800, 8.0900, 113, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2026_03'),
    ('2026-03-21', '2026-03-28', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 7.2600, 6.5000, 8.2000, 115, 'CASO_REAL_REPACTUACAO_ELDORADO', 'SEED_MS_S10_2026_P1_ELDORADO'),
    ('2026-04-01', '2026-04-07', 'MATO GROSSO DO SUL', 'OLEO DIESEL S10', 7.3500, 6.8900, 8.1600, 119, 'SEED_ANP_MS_MENSAL', 'SEED_MS_S10_2026_04')
ON CONFLICT (data_inicio_semana, estado, produto) DO UPDATE 
SET 
    preco_medio_revenda = EXCLUDED.preco_medio_revenda,
    preco_minimo = EXCLUDED.preco_minimo,
    preco_maximo = EXCLUDED.preco_maximo,
    postos_pesquisados = EXCLUDED.postos_pesquisados,
    fonte_url = EXCLUDED.fonte_url;
