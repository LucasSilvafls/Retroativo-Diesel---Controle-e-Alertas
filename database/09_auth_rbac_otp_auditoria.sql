-- ====================================================================
-- MIGRAÇÃO 09: CONTROLE DE ACESSO FECHADO (FAIL-CLOSED), RBAC
-- (ADMIN / GESTOR / AUDITOR), 2FA POR CÓDIGO NO E-MAIL (OTP) E
-- AUDITORIA PERSISTENTE DE SEGURANÇA
-- ====================================================================

-- 1. Evoluir tabela public.perfis_usuario com papel AUDITOR, status ativo e permissão de exportação
DO $$
DECLARE
    v_constraint_name TEXT;
BEGIN
    SELECT c.conname INTO v_constraint_name
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'perfis_usuario'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%perfil%';

    IF v_constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.perfis_usuario DROP CONSTRAINT %I', v_constraint_name);
    END IF;
END $$;

ALTER TABLE public.perfis_usuario
    ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS pode_exportar BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS convidado_por UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS ultimo_login_em TIMESTAMPTZ;

-- Normalizar eventuais perfis legados 'ANALISTA' para 'AUDITOR' (menor privilégio)
UPDATE public.perfis_usuario
SET perfil = 'AUDITOR'
WHERE perfil = 'ANALISTA';

-- Garantir que ADMIN e GESTOR existentes mantenham permissão de exportação por padrão
UPDATE public.perfis_usuario
SET pode_exportar = TRUE
WHERE perfil IN ('ADMIN', 'GESTOR') AND pode_exportar = FALSE;

-- Garantir que AUDITOR nunca tenha exportação ativa por padrão
UPDATE public.perfis_usuario
SET pode_exportar = FALSE
WHERE perfil = 'AUDITOR';

ALTER TABLE public.perfis_usuario
    ALTER COLUMN perfil SET DEFAULT 'AUDITOR';

ALTER TABLE public.perfis_usuario
    ADD CONSTRAINT chk_perfis_usuario_perfil
    CHECK (perfil IN ('AUDITOR', 'GESTOR', 'ADMIN'));

CREATE INDEX IF NOT EXISTS idx_perfis_usuario_email_ativo
    ON public.perfis_usuario(LOWER(email), ativo);

-- 2. Atualizar funções de papel e anti-escalonamento (Fail-Closed para contas inativas)
CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS VARCHAR
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
    v_role VARCHAR;
    v_ativo BOOLEAN;
BEGIN
    IF (COALESCE(auth.jwt()->>'role', '') = 'service_role') THEN
        RETURN 'ADMIN';
    END IF;

    SELECT perfil, ativo INTO v_role, v_ativo
    FROM public.perfis_usuario
    WHERE id = auth.uid();

    IF v_ativo IS DISTINCT FROM TRUE THEN
        RETURN 'BLOQUEADO';
    END IF;

    RETURN COALESCE(v_role, 'AUDITOR');
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_novo_usuario()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    INSERT INTO public.perfis_usuario (id, nome, email, perfil, ativo, pode_exportar)
    VALUES (
        NEW.id,
        LEFT(COALESCE(NEW.raw_user_meta_data->>'nome', split_part(NEW.email, '@', 1)), 255),
        LOWER(NEW.email),
        'AUDITOR',
        TRUE,
        FALSE
    )
    ON CONFLICT (id) DO UPDATE
    SET email = LOWER(EXCLUDED.email),
        atualizado_em = NOW();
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
    IF (NEW.ativo IS DISTINCT FROM OLD.ativo) AND (public.get_current_user_role() <> 'ADMIN') THEN
        RAISE EXCEPTION 'Acesso negado: apenas administradores podem ativar ou desativar contas.';
    END IF;
    IF (NEW.pode_exportar IS DISTINCT FROM OLD.pode_exportar) AND (public.get_current_user_role() <> 'ADMIN') THEN
        RAISE EXCEPTION 'Acesso negado: apenas administradores podem alterar permissão de exportação.';
    END IF;
    IF (NEW.email IS DISTINCT FROM OLD.email) AND (public.get_current_user_role() <> 'ADMIN') THEN
        RAISE EXCEPTION 'Acesso negado: alteração direta de e-mail não permitida.';
    END IF;
    NEW.atualizado_em := NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_prevent_role_self_escalation ON public.perfis_usuario;
CREATE TRIGGER tr_prevent_role_self_escalation
    BEFORE UPDATE ON public.perfis_usuario
    FOR EACH ROW EXECUTE FUNCTION public.prevent_role_self_escalation();

-- 3. Endurecer RLS em tabelas sensíveis (bloquear leitura direta de tarifas/contratos para AUDITOR e anônimos)
DROP POLICY IF EXISTS "Perfis: leitura propria ou gestor/admin" ON public.perfis_usuario;
CREATE POLICY "Perfis: leitura propria ou admin"
    ON public.perfis_usuario FOR SELECT
    TO authenticated
    USING (
        (auth.uid() = id AND ativo = TRUE)
        OR public.get_current_user_role() = 'ADMIN'
    );

DROP POLICY IF EXISTS "Clientes: leitura para autenticados" ON public.clientes;
DROP POLICY IF EXISTS "Clientes: leitura restrita a Gestor/Admin" ON public.clientes;
CREATE POLICY "Clientes: leitura restrita a Gestor/Admin"
    ON public.clientes FOR SELECT
    TO authenticated
    USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

DROP POLICY IF EXISTS "Contratos: leitura para autenticados" ON public.contratos;
DROP POLICY IF EXISTS "Contratos: leitura restrita a Gestor/Admin" ON public.contratos;
CREATE POLICY "Contratos: leitura restrita a Gestor/Admin"
    ON public.contratos FOR SELECT
    TO authenticated
    USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

DROP POLICY IF EXISTS "Serviços: leitura para autenticados" ON public.servicos_contrato;
DROP POLICY IF EXISTS "Serviços: leitura restrita a Gestor/Admin" ON public.servicos_contrato;
CREATE POLICY "Serviços: leitura restrita a Gestor/Admin"
    ON public.servicos_contrato FOR SELECT
    TO authenticated
    USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

DROP POLICY IF EXISTS "Reajustes: leitura para autenticados" ON public.historico_reajustes;
DROP POLICY IF EXISTS "Reajustes: leitura restrita a Gestor/Admin" ON public.historico_reajustes;
CREATE POLICY "Reajustes: leitura restrita a Gestor/Admin"
    ON public.historico_reajustes FOR SELECT
    TO authenticated
    USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

-- ANP: apenas usuários autenticados ativos (sem acesso anônimo)
DROP POLICY IF EXISTS "ANP: leitura pública oficial" ON public.historico_anp;
DROP POLICY IF EXISTS "ANP: leitura autenticados ativos" ON public.historico_anp;
CREATE POLICY "ANP: leitura autenticados ativos"
    ON public.historico_anp FOR SELECT
    TO authenticated
    USING (public.get_current_user_role() IN ('AUDITOR', 'GESTOR', 'ADMIN'));

-- 4. Tabela de Desafios 2FA por Código no E-mail (acesso 100% restrito ao backend service_role)
CREATE TABLE IF NOT EXISTS public.auth_email_otps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    code_hash VARCHAR(128) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    used_at TIMESTAMPTZ,
    ip_origem VARCHAR(64),
    user_agent VARCHAR(255),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_email_otps_user_active
    ON public.auth_email_otps(user_id, criado_em DESC)
    WHERE used_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_auth_email_otps_expires
    ON public.auth_email_otps(expires_at);

ALTER TABLE public.auth_email_otps ENABLE ROW LEVEL SECURITY;
-- Sem policies para anon/authenticated: somente service_role (backend) manipula OTPs

-- 5. Tabela Append-Only de Auditoria de Segurança e Acessos
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    email VARCHAR(255),
    perfil VARCHAR(30),
    acao VARCHAR(64) NOT NULL,
    recurso VARCHAR(160),
    ip_origem VARCHAR(64),
    user_agent VARCHAR(255),
    detalhes JSONB NOT NULL DEFAULT '{}'::jsonb,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_criado_em
    ON public.security_audit_logs(criado_em DESC);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_email_acao
    ON public.security_audit_logs(LOWER(email), acao, criado_em DESC);

ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Auditoria seguranca: leitura restrita a Admin" ON public.security_audit_logs;
CREATE POLICY "Auditoria seguranca: leitura restrita a Admin"
    ON public.security_audit_logs FOR SELECT
    TO authenticated
    USING (public.get_current_user_role() = 'ADMIN');

-- Sem policies de INSERT/UPDATE/DELETE para anon/authenticated:
-- inserções são gravadas exclusivamente via backend (service_role) e registros são imutáveis.
