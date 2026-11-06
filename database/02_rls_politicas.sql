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

-- 2. Função Auxiliar para Identificar Perfil do Usuário Atual
CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS VARCHAR AS $$
DECLARE
    v_role VARCHAR;
BEGIN
    -- 1. Se for service_role (usado pelo bot de extração no GitHub Actions), autorização máxima
    IF (COALESCE(auth.jwt()->>'role', '') = 'service_role') THEN
        RETURN 'ADMIN';
    END IF;

    -- 2. Consultar perfil na tabela pública
    SELECT perfil INTO v_role
    FROM public.perfis_usuario
    WHERE id = auth.uid();

    RETURN COALESCE(v_role, 'ANALISTA');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- 3. Trigger Automático para Criar Perfil quando Usuário se Cadastra no Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_novo_usuario()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.perfis_usuario (id, nome, email, perfil)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'nome', split_part(NEW.email, '@', 1)),
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'perfil', 'ANALISTA')
    )
    ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS tr_on_auth_user_created ON auth.users;
CREATE TRIGGER tr_on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_novo_usuario();

-- ====================================================================
-- POLÍTICAS: PERFIS DE USUÁRIO (perfis_usuario)
-- ====================================================================
DROP POLICY IF EXISTS "Perfis: leitura por autenticados" ON public.perfis_usuario;
CREATE POLICY "Perfis: leitura por autenticados" 
ON public.perfis_usuario FOR SELECT 
TO authenticated 
USING (TRUE);

DROP POLICY IF EXISTS "Perfis: auto-atualização ou admin" ON public.perfis_usuario;
CREATE POLICY "Perfis: auto-atualização ou admin" 
ON public.perfis_usuario FOR UPDATE 
TO authenticated 
USING (auth.uid() = id OR public.get_current_user_role() = 'ADMIN')
WITH CHECK (auth.uid() = id OR public.get_current_user_role() = 'ADMIN');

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
-- POLÍTICAS: SÉRIE HISTÓRICA ANP (historico_anp)
-- ====================================================================
DROP POLICY IF EXISTS "ANP: leitura pública para autenticados" ON public.historico_anp;
CREATE POLICY "ANP: leitura pública para autenticados" 
ON public.historico_anp FOR SELECT 
TO authenticated 
USING (TRUE);

DROP POLICY IF EXISTS "ANP: inserção e atualização permitida" ON public.historico_anp;
CREATE POLICY "ANP: inserção e atualização permitida" 
ON public.historico_anp FOR INSERT 
TO authenticated 
WITH CHECK (TRUE);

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
