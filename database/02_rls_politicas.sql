-- ====================================================================
-- SISTEMA RETROATIVO AUTOMÁTICO - SEGURANÇA E POLÍTICAS RLS (SUPABASE)
-- Papéis Suportados: ANALISTA, GESTOR, ADMIN, SERVICE_ROLE (BOT)
-- ====================================================================

-- 1. Habilitar RLS em todas as tabelas públicas
ALTER TABLE public.perfis_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contratos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.servicos_contrato ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historico_anp ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historico_reajustes ENABLE ROW LEVEL SECURITY;

-- 2. Função Auxiliar para Identificar Perfil do Usuário Atual (search_path fixo)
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
    -- 1. Se for service_role (usado pelo bot/rotinas backend autorizadas), autorização máxima
    IF (COALESCE(auth.jwt()->>'role', '') = 'service_role') THEN
        RETURN 'ADMIN';
    END IF;

    -- 2. Consultar perfil na tabela pública
    SELECT perfil INTO v_role
    FROM public.perfis_usuario
    WHERE id = auth.uid();

    RETURN COALESCE(v_role, 'ANALISTA');
END;
$$;

-- 3. Trigger Automático para Criar Perfil no Supabase Auth (NUNCA confia em raw_user_meta_data->>'perfil')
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

-- 4. Trigger Anti-Escalonamento de Privilégio em perfis_usuario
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

-- ====================================================================
-- POLÍTICAS: PERFIS DE USUÁRIO (perfis_usuario)
-- ====================================================================
DROP POLICY IF EXISTS "Perfis: leitura por autenticados" ON public.perfis_usuario;
CREATE POLICY "Perfis: leitura propria ou gestor/admin"
ON public.perfis_usuario FOR SELECT
TO authenticated
USING (auth.uid() = id OR public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

DROP POLICY IF EXISTS "Perfis: auto-atualização ou admin" ON public.perfis_usuario;
CREATE POLICY "Perfis: auto-atualização sem mudar perfil ou admin"
ON public.perfis_usuario FOR UPDATE
TO authenticated
USING (auth.uid() = id OR public.get_current_user_role() = 'ADMIN')
WITH CHECK (
    public.get_current_user_role() = 'ADMIN'
    OR (
        auth.uid() = id
        AND perfil = (SELECT pu.perfil FROM public.perfis_usuario pu WHERE pu.id = auth.uid())
    )
);

-- ====================================================================
-- POLÍTICAS: CLIENTES (clientes)
-- ====================================================================
DROP POLICY IF EXISTS "Clientes: leitura para autenticados" ON public.clientes;
CREATE POLICY "Clientes: leitura para autenticados"
ON public.clientes FOR SELECT
TO authenticated
USING (TRUE);

DROP POLICY IF EXISTS "Clientes: modificação restrita a Gestor/Admin" ON public.clientes;
CREATE POLICY "Clientes: modificação restrita a Gestor/Admin"
ON public.clientes FOR ALL
TO authenticated
USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'))
WITH CHECK (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

-- ====================================================================
-- POLÍTICAS: CONTRATOS (contratos)
-- ====================================================================
DROP POLICY IF EXISTS "Contratos: leitura para autenticados" ON public.contratos;
CREATE POLICY "Contratos: leitura para autenticados"
ON public.contratos FOR SELECT
TO authenticated
USING (TRUE);

DROP POLICY IF EXISTS "Contratos: modificação restrita a Gestor/Admin" ON public.contratos;
CREATE POLICY "Contratos: modificação restrita a Gestor/Admin"
ON public.contratos FOR ALL
TO authenticated
USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'))
WITH CHECK (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

-- ====================================================================
-- POLÍTICAS: SERVIÇOS DO CONTRATO (servicos_contrato)
-- ====================================================================
DROP POLICY IF EXISTS "Serviços: leitura para autenticados" ON public.servicos_contrato;
CREATE POLICY "Serviços: leitura para autenticados"
ON public.servicos_contrato FOR SELECT
TO authenticated
USING (TRUE);

DROP POLICY IF EXISTS "Serviços: modificação restrita a Gestor/Admin" ON public.servicos_contrato;
CREATE POLICY "Serviços: modificação restrita a Gestor/Admin"
ON public.servicos_contrato FOR ALL
TO authenticated
USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'))
WITH CHECK (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

-- ====================================================================
-- POLÍTICAS: SÉRIE HISTÓRICA ANP (historico_anp — dado público oficial, escrita restrita)
-- ====================================================================
DROP POLICY IF EXISTS "ANP: leitura pública para autenticados" ON public.historico_anp;
DROP POLICY IF EXISTS "ANP: leitura pública oficial" ON public.historico_anp;
CREATE POLICY "ANP: leitura pública oficial"
ON public.historico_anp FOR SELECT
TO anon, authenticated
USING (TRUE);

DROP POLICY IF EXISTS "ANP: inserção e atualização permitida" ON public.historico_anp;
DROP POLICY IF EXISTS "ANP: escrita restrita a Admin" ON public.historico_anp;
CREATE POLICY "ANP: escrita restrita a Admin"
ON public.historico_anp FOR ALL
TO authenticated
USING (public.get_current_user_role() = 'ADMIN')
WITH CHECK (public.get_current_user_role() = 'ADMIN');

-- ====================================================================
-- POLÍTICAS: HISTÓRICO DE REAJUSTES / HOMOLOGAÇÃO (historico_reajustes)
-- ====================================================================
DROP POLICY IF EXISTS "Reajustes: leitura para autenticados" ON public.historico_reajustes;
CREATE POLICY "Reajustes: leitura para autenticados"
ON public.historico_reajustes FOR SELECT
TO authenticated
USING (TRUE);

DROP POLICY IF EXISTS "Reajustes: homologação restrita a Gestor/Admin" ON public.historico_reajustes;
CREATE POLICY "Reajustes: homologação restrita a Gestor/Admin"
ON public.historico_reajustes FOR INSERT
TO authenticated
WITH CHECK (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));
