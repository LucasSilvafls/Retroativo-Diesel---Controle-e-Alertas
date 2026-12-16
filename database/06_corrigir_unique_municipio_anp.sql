-- ====================================================================
-- SISTEMA RETROATIVO AUTOMÁTICO - MIGRAÇÃO COMPLETA DE MUNICÍPIO ANP
-- Adiciona suporte a Estado (MS) + Município (Três Lagoas) na mesma semana
-- e habilita UPSERT idempotente por (data_inicio_semana, estado, municipio, produto)
-- ====================================================================

-- 1. Adicionar colunas oficiais do padrão ANP caso ainda não existam
ALTER TABLE public.historico_anp
ADD COLUMN IF NOT EXISTS regiao VARCHAR(50) DEFAULT 'CENTRO OESTE',
ADD COLUMN IF NOT EXISTS municipio VARCHAR(100),
ADD COLUMN IF NOT EXISTS unidade_medida VARCHAR(20) DEFAULT 'R$ / litro',
ADD COLUMN IF NOT EXISTS desvio_padrao NUMERIC(10, 4),
ADD COLUMN IF NOT EXISTS margem_media NUMERIC(10, 4),
ADD COLUMN IF NOT EXISTS coef_variacao NUMERIC(10, 4);

-- 2. Garantir que registros legados sem município recebam o valor padrão estadual
UPDATE public.historico_anp
SET
    regiao = COALESCE(regiao, 'CENTRO OESTE'),
    unidade_medida = COALESCE(unidade_medida, 'R$ / litro'),
    municipio = 'MATO GROSSO DO SUL (ESTADO)'
WHERE municipio IS NULL OR municipio = '';

-- 3. Remover a constraint antiga sem município (caso exista)
ALTER TABLE public.historico_anp
DROP CONSTRAINT IF EXISTS uk_semana_estado_produto;

-- 4. Criar a constraint única composta incluindo município
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'uk_semana_estado_municipio_produto'
    ) THEN
        ALTER TABLE public.historico_anp
        ADD CONSTRAINT uk_semana_estado_municipio_produto
        UNIQUE (data_inicio_semana, estado, municipio, produto);
    END IF;
END $$;

-- 5. Índice otimizado para consultas por ano, produto e município
CREATE INDEX IF NOT EXISTS idx_anp_ano_produto_municipio
ON public.historico_anp(data_inicio_semana, produto, estado, municipio);
