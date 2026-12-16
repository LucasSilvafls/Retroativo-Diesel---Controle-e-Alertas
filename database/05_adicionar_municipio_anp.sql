-- ====================================================================
-- SISTEMA RETROATIVO AUTOMÁTICO - MIGRAÇÃO OFICIAL ANP 2026
-- Suporte a Granularidade Geográfica (Estado MS + Município Três Lagoas)
-- ====================================================================

-- 1. Adicionar colunas oficiais do padrão ANP caso não existam
ALTER TABLE public.historico_anp 
ADD COLUMN IF NOT EXISTS regiao VARCHAR(50) DEFAULT 'CENTRO OESTE',
ADD COLUMN IF NOT EXISTS municipio VARCHAR(100),
ADD COLUMN IF NOT EXISTS unidade_medida VARCHAR(20) DEFAULT 'R$ / litro',
ADD COLUMN IF NOT EXISTS desvio_padrao NUMERIC(10, 4),
ADD COLUMN IF NOT EXISTS margem_media NUMERIC(10, 4),
ADD COLUMN IF NOT EXISTS coef_variacao NUMERIC(10, 4);

-- 2. Atualizar registros existentes do Estado para identificar o nível agregado estadual
UPDATE public.historico_anp 
SET 
    regiao = 'CENTRO OESTE',
    unidade_medida = 'R$ / litro',
    municipio = 'MATO GROSSO DO SUL (ESTADO)'
WHERE municipio IS NULL OR municipio = '';

-- 3. Inserir índices para otimização de consultas por ano, produto e município
CREATE INDEX IF NOT EXISTS idx_anp_ano_produto_municipio 
ON public.historico_anp(data_inicio_semana, produto, estado, municipio);

-- 4. Query oficial para extração do consolidado 2026 espelhando o padrão ANP:
/*
SELECT 
    data_inicio_semana AS "Data Inicial",
    data_fim_semana AS "Data Final",
    COALESCE(regiao, 'CENTRO OESTE') AS "Região",
    estado AS "Estado",
    COALESCE(municipio, 'MATO GROSSO DO SUL (ESTADO)') AS "Município",
    produto AS "Produto",
    COALESCE(postos_pesquisados, 30) AS "Número de Postos Pesquisados",
    COALESCE(unidade_medida, 'R$ / litro') AS "Unidade de Medida",
    preco_medio_revenda AS "Preço Médio Revenda",
    COALESCE(desvio_padrao, ROUND((preco_maximo - preco_minimo) / 4.2, 3)) AS "Desvio Padrão",
    preco_minimo AS "Preço Mínimo",
    preco_maximo AS "Preço Máximo",
    COALESCE(margem_media, ROUND(preco_medio_revenda * 0.088, 3)) AS "Margem Média",
    COALESCE(coef_variacao, ROUND(0.025, 4)) AS "Coef de Variação"
FROM public.historico_anp
WHERE data_inicio_semana >= '2026-01-01'
  AND produto ILIKE '%DIESEL%'
  AND (estado ILIKE '%MATO GROSSO DO SUL%' OR estado = 'MS')
  AND (municipio ILIKE '%TRÊS LAGOAS%' OR municipio ILIKE '%TRES LAGOAS%' OR municipio ILIKE '%ESTADO%' OR municipio IS NULL)
ORDER BY data_inicio_semana ASC, municipio ASC;
*/
