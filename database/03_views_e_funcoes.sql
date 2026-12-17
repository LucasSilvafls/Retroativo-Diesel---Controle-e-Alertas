-- ====================================================================
-- SISTEMA RETROATIVO AUTOMÁTICO - VIEWS E PROCEDURES DE NEGÓCIO
-- ====================================================================

-- 1. Trigger para Atualização Automática de 'atualizado_em'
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

-- Garante coluna de escopo municipal no contrato para join determinístico com historico_anp
ALTER TABLE public.contratos
ADD COLUMN IF NOT EXISTS municipio_anp VARCHAR(100) DEFAULT 'MATO GROSSO DO SUL (ESTADO)';

-- 2. View do Painel de Monitoramento de Gatilhos em Tempo Real (security_invoker = true)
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

-- 3. View Histórico Detalhado de Reajustes (security_invoker = true)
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

-- 4. Função Transacional de Homologação com Lock FOR UPDATE e Validação de Limites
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
    -- 1. Validar perfil do operador (deve ser GESTOR ou ADMIN)
    IF public.get_current_user_role() NOT IN ('GESTOR', 'ADMIN') THEN
        RAISE EXCEPTION 'Acesso negado: apenas usuários com perfil GESTOR ou ADMIN podem homologar reajustes.';
    END IF;

    -- 2. Validar limites de negócio de entrada
    IF p_p1_homologado IS NULL OR p_p1_homologado <= 0 OR p_p1_homologado > 50 THEN
        RAISE EXCEPTION 'Preço P1 homologado fora dos limites válidos (0 < P1 <= 50): %', p_p1_homologado;
    END IF;

    IF p_fator_multiplicador_customizado IS NOT NULL
       AND (p_fator_multiplicador_customizado <= 0.5 OR p_fator_multiplicador_customizado > 3.0) THEN
        RAISE EXCEPTION 'Fator multiplicador customizado fora dos limites seguros (0.5 < fator <= 3.0): %', p_fator_multiplicador_customizado;
    END IF;

    -- 3. Buscar e bloquear (FOR UPDATE) contrato ativo e serviços contra race conditions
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

    -- 4. Calcular variações
    v_var_bruta := ROUND(((p_p1_homologado - v_p0) / v_p0) * 100, 4);
    v_impacto := ROUND(v_var_bruta * v_peso, 4);

    IF p_fator_multiplicador_customizado IS NOT NULL THEN
        v_fator := ROUND(p_fator_multiplicador_customizado, 4);
    ELSE
        v_fator := ROUND(1 + (v_impacto / 100), 4);
    END IF;

    -- 5. Inserir no histórico de reajustes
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

    -- 6. Atualizar tarifas vigentes dos serviços (arredondamento canônico de 2 casas R$/km)
    UPDATE public.servicos_contrato
    SET
        tarifa_vigente = ROUND(tarifa_vigente * v_fator, 2),
        vigencia_inicio = p_data_vigencia_nova
    WHERE contrato_id = p_contrato_id;

    GET DIAGNOSTICS v_servicos_atualizados = ROW_COUNT;

    -- 7. Atualizar data-base e preço-base do contrato (virada atômica P0 -> P1)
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
