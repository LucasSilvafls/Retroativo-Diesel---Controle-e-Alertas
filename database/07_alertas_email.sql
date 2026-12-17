-- ====================================================================
-- ETAPA 2: ALERTAS POR E-MAIL (DESTINATÁRIOS + HISTÓRICO DE DISPAROS)
-- ====================================================================

CREATE TABLE IF NOT EXISTS public.alertas_destinatarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome VARCHAR(120) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    cargo VARCHAR(120),
    receber_gatilho BOOLEAN NOT NULL DEFAULT TRUE,
    receber_resumo_semanal BOOLEAN NOT NULL DEFAULT FALSE,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.alertas_historico (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo VARCHAR(40) NOT NULL CHECK (tipo IN ('GATILHO_CONTRATUAL', 'TESTE_MANUAL', 'RESUMO_ANP')),
    contrato_codigo VARCHAR(100),
    praca_anp VARCHAR(40),
    assunto TEXT NOT NULL,
    destinatarios TEXT[] NOT NULL DEFAULT '{}',
    total_destinatarios INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(30) NOT NULL CHECK (status IN ('ENVIADO', 'SIMULADO_SEM_SMTP', 'ERRO')),
    mensagem_erro TEXT,
    detalhes JSONB NOT NULL DEFAULT '{}'::jsonb,
    disparado_por VARCHAR(120),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alertas_destinatarios_ativo
    ON public.alertas_destinatarios(ativo, email);

CREATE INDEX IF NOT EXISTS idx_alertas_historico_criado_em
    ON public.alertas_historico(criado_em DESC);

-- Índice único parcial para impedir race conditions em disparos automáticos da mesma semana
CREATE UNIQUE INDEX IF NOT EXISTS uk_alertas_idempotencia_semana
    ON public.alertas_historico (
        tipo,
        COALESCE(contrato_codigo, ''),
        COALESCE(detalhes->>'weekStart', ''),
        COALESCE(detalhes->>'scope', '')
    )
    WHERE (detalhes->>'automated') = 'true'
      AND status IN ('ENVIADO', 'SIMULADO_SEM_SMTP');

DROP TRIGGER IF EXISTS tr_alertas_destinatarios_atualizado_em ON public.alertas_destinatarios;
CREATE TRIGGER tr_alertas_destinatarios_atualizado_em
    BEFORE UPDATE ON public.alertas_destinatarios
    FOR EACH ROW EXECUTE FUNCTION public.set_atualizado_em();

ALTER TABLE public.alertas_destinatarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alertas_historico ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Leitura pública autenticada destinatarios" ON public.alertas_destinatarios;
DROP POLICY IF EXISTS "Destinatarios: acesso restrito a Gestor/Admin" ON public.alertas_destinatarios;
CREATE POLICY "Destinatarios: acesso restrito a Gestor/Admin"
    ON public.alertas_destinatarios
    FOR ALL
    TO authenticated
    USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'))
    WITH CHECK (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

DROP POLICY IF EXISTS "Leitura pública autenticada historico alertas" ON public.alertas_historico;
DROP POLICY IF EXISTS "Historico alertas: leitura restrita a Gestor/Admin" ON public.alertas_historico;
CREATE POLICY "Historico alertas: leitura restrita a Gestor/Admin"
    ON public.alertas_historico
    FOR SELECT
    TO authenticated
    USING (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));

DROP POLICY IF EXISTS "Historico alertas: insercao restrita a Gestor/Admin" ON public.alertas_historico;
CREATE POLICY "Historico alertas: insercao restrita a Gestor/Admin"
    ON public.alertas_historico
    FOR INSERT
    TO authenticated
    WITH CHECK (public.get_current_user_role() IN ('GESTOR', 'ADMIN'));
