-- ====================================================================
-- MIGRAÇÃO 08: HARDENING DE SEGURANÇA (RLS, VIEWS, LOCKS), AUDITORIA DE
-- PARÂMETROS CONTRATUAIS E GOVERNANÇA / RETENÇÃO LGPD
-- ====================================================================

-- 1. Constraints de Domínio / Limites de Negócio em Contratos e Serviços
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_contratos_limites_negocio'
    ) THEN
        ALTER TABLE public.contratos
        ADD CONSTRAINT chk_contratos_limites_negocio
        CHECK (
            preco_base_p0 > 0 AND preco_base_p0 <= 50
            AND peso_diesel > 0 AND peso_diesel <= 1
            AND percentual_gatilho > 0 AND percentual_gatilho <= 100
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_servicos_tarifa_positiva'
    ) THEN
        ALTER TABLE public.servicos_contrato
        ADD CONSTRAINT chk_servicos_tarifa_positiva
        CHECK (tarifa_vigente > 0 AND tarifa_vigente <= 1000);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_historico_anp_precos_validos'
    ) THEN
        ALTER TABLE public.historico_anp
        ADD CONSTRAINT chk_historico_anp_precos_validos
        CHECK (
            preco_medio_revenda > 0 AND preco_medio_revenda <= 50
            AND (preco_minimo IS NULL OR preco_minimo > 0)
            AND (preco_maximo IS NULL OR preco_maximo >= preco_medio_revenda)
        );
    END IF;
END $$;

-- 2. Tabela Imutável de Auditoria de Parâmetros Contratuais (Rastreabilidade PIN & LGPD)
CREATE TABLE IF NOT EXISTS public.contratos_auditoria (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contrato_id VARCHAR(120) NOT NULL,
    contrato_codigo VARCHAR(120) NOT NULL,
    acao VARCHAR(40) NOT NULL CHECK (acao IN ('CRIAR_CONTRATO', 'ATUALIZAR_PARAMETROS', 'NOVA_FASE', 'EXCLUIR_CONTRATO', 'RESTAURAR_PADRAO', 'HOMOLOGAR_REAJUSTE')),
    operador VARCHAR(160) NOT NULL DEFAULT 'Gestão Contratual',
    ip_origem VARCHAR(64),
    user_agent VARCHAR(255),
    valores_anteriores JSONB,
    valores_novos JSONB,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contratos_auditoria_criado_em
    ON public.contratos_auditoria(criado_em DESC, contrato_codigo);

ALTER TABLE public.contratos_auditoria ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Auditoria contratos: leitura Gestor/Admin" ON public.contratos_auditoria;
CREATE POLICY "Auditoria contratos: leitura Gestor/Admin"
    ON public.contratos_auditoria
    FOR SELECT
    TO authenticated
    USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

DROP POLICY IF EXISTS "Auditoria contratos: insercao Gestor/Admin" ON public.contratos_auditoria;
CREATE POLICY "Auditoria contratos: insercao Gestor/Admin"
    ON public.contratos_auditoria
    FOR INSERT
    TO authenticated
    WITH CHECK (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));
-- Sem policies de UPDATE ou DELETE: trilha de auditoria append-only

-- 3. Reaplicar Hardening de Funções SECURITY DEFINER e Anti-Escalonamento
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

-- 4. Políticas Endurecidas em historico_anp, alertas_destinatarios e alertas_historico
DROP POLICY IF EXISTS "ANP: inserção e atualização permitida" ON public.historico_anp;
DROP POLICY IF EXISTS "ANP: leitura pública para autenticados" ON public.historico_anp;
DROP POLICY IF EXISTS "ANP: leitura pública oficial" ON public.historico_anp;
DROP POLICY IF EXISTS "ANP: escrita restrita a Admin" ON public.historico_anp;

CREATE POLICY "ANP: leitura pública oficial"
    ON public.historico_anp FOR SELECT
    TO anon, authenticated
    USING (TRUE);

CREATE POLICY "ANP: escrita restrita a Admin"
    ON public.historico_anp FOR ALL
    TO authenticated
    USING (public.get_current_user_role() = 'ADMIN')
    WITH CHECK (public.get_current_user_role() = 'ADMIN');

DROP POLICY IF EXISTS "Leitura pública autenticada destinatarios" ON public.alertas_destinatarios;
DROP POLICY IF EXISTS "Destinatarios: acesso restrito a Gestor/Admin" ON public.alertas_destinatarios;
CREATE POLICY "Destinatarios: acesso restrito a Gestor/Admin"
    ON public.alertas_destinatarios FOR ALL
    TO authenticated
    USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'))
    WITH CHECK (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

DROP POLICY IF EXISTS "Leitura pública autenticada historico alertas" ON public.alertas_historico;
DROP POLICY IF EXISTS "Historico alertas: leitura restrita a Gestor/Admin" ON public.alertas_historico;
DROP POLICY IF EXISTS "Historico alertas: insercao restrita a Gestor/Admin" ON public.alertas_historico;

CREATE POLICY "Historico alertas: leitura restrita a Gestor/Admin"
    ON public.alertas_historico FOR SELECT
    TO authenticated
    USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

CREATE POLICY "Historico alertas: insercao restrita a Gestor/Admin"
    ON public.alertas_historico FOR INSERT
    TO authenticated
    WITH CHECK (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

CREATE UNIQUE INDEX IF NOT EXISTS uk_alertas_idempotencia_semana
    ON public.alertas_historico (
        tipo,
        COALESCE(contrato_codigo, ''),
        COALESCE(detalhes->>'weekStart', ''),
        COALESCE(detalhes->>'scope', '')
    )
    WHERE (detalhes->>'automated') = 'true'
      AND status IN ('ENVIADO', 'SIMULADO_SEM_SMTP');

-- 5. Funções LGPD: Retenção/Anonimização Automática (Art. 15/16) e Direito de Eliminação do Titular (Art. 18, VI)
CREATE OR REPLACE FUNCTION public.fn_anonimizar_alertas_antigos_lgpd(
    p_dias_retencao INTEGER DEFAULT 180
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_afetados INTEGER := 0;
BEGIN
    IF public.get_current_user_role() <> 'ADMIN' THEN
        RAISE EXCEPTION 'Acesso negado: apenas ADMIN pode executar rotinas de retenção LGPD.';
    END IF;

    UPDATE public.alertas_historico
    SET
        destinatarios = ARRAY['[anonimizado-lgpd]'],
        detalhes = detalhes - 'senderIp'
    WHERE criado_em < (NOW() - make_interval(days => GREATEST(30, p_dias_retencao)))
      AND destinatarios <> ARRAY['[anonimizado-lgpd]'];

    GET DIAGNOSTICS v_afetados = ROW_COUNT;
    RETURN v_afetados;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_remover_titular_lgpd(
    p_email TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_email_norm TEXT := LOWER(TRIM(COALESCE(p_email, '')));
    v_removidos INTEGER := 0;
    v_logs_higienizados INTEGER := 0;
BEGIN
    IF public.get_current_user_role() <> 'ADMIN' THEN
        RAISE EXCEPTION 'Acesso negado: apenas ADMIN pode processar exclusão de titular LGPD.';
    END IF;

    IF v_email_norm = '' THEN
        RAISE EXCEPTION 'Informe um e-mail válido.';
    END IF;

    DELETE FROM public.alertas_destinatarios
    WHERE LOWER(email) = v_email_norm;
    GET DIAGNOSTICS v_removidos = ROW_COUNT;

    UPDATE public.alertas_historico
    SET destinatarios = array_remove(destinatarios, v_email_norm)
    WHERE v_email_norm = ANY(destinatarios);
    GET DIAGNOSTICS v_logs_higienizados = ROW_COUNT;

    RETURN jsonb_build_object(
        'sucesso', TRUE,
        'cadastros_removidos', v_removidos,
        'logs_higienizados', v_logs_higienizados
    );
END;
$$;
