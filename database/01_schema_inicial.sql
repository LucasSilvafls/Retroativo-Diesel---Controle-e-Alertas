-- ====================================================================
-- SISTEMA RETROATIVO AUTOMÁTICO - DDL DE ESTRUTURA E SEED INICIAL
-- Cliente Piloto: Eldorado Brasil Celulose
-- Operador: Casagrande Locações e Transportes
-- ====================================================================

-- 1. Extensões necessárias
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. Perfis de Usuário (Integrado com Supabase Auth)
CREATE TABLE IF NOT EXISTS public.perfis_usuario (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    nome VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    cargo VARCHAR(100),
    perfil VARCHAR(20) NOT NULL DEFAULT 'ANALISTA' CHECK (perfil IN ('ANALISTA', 'GESTOR', 'ADMIN')),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Clientes
CREATE TABLE IF NOT EXISTS public.clientes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    razao_social VARCHAR(255) NOT NULL,
    nome_fantasia VARCHAR(255) NOT NULL,
    cnpj VARCHAR(20) UNIQUE NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Contratos
CREATE TABLE IF NOT EXISTS public.contratos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cliente_id UUID NOT NULL REFERENCES public.clientes(id) ON DELETE RESTRICT,
    codigo_contrato VARCHAR(100) NOT NULL UNIQUE,
    objeto TEXT NOT NULL,
    estado_anp VARCHAR(2) NOT NULL DEFAULT 'MS',
    produto_anp VARCHAR(50) NOT NULL DEFAULT 'OLEO DIESEL S10',
    peso_diesel NUMERIC(8, 4) NOT NULL DEFAULT 0.3702, -- Ex: 37.02%
    tipo_gatilho VARCHAR(20) NOT NULL DEFAULT 'BRUTO' CHECK (tipo_gatilho IN ('BRUTO', 'PONDERADO')),
    percentual_gatilho NUMERIC(6, 4) NOT NULL DEFAULT 8.0000, -- Ex: 8.00%
    preco_base_p0 NUMERIC(10, 4) NOT NULL, -- Ex: 5.9600
    data_base_p0 DATE NOT NULL, -- Ex: 2025-06-30
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Serviços do Contrato (Tarifas Unitárias por Km)
CREATE TABLE IF NOT EXISTS public.servicos_contrato (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contrato_id UUID NOT NULL REFERENCES public.contratos(id) ON DELETE CASCADE,
    nome_servico VARCHAR(100) NOT NULL, -- Ex: Transporte Prancha, Transporte Plataforma
    unidade_medida VARCHAR(20) NOT NULL DEFAULT 'Km',
    tarifa_vigente NUMERIC(12, 4) NOT NULL, -- Ex: 8.6200, 6.1000
    vigencia_inicio DATE NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uk_contrato_servico UNIQUE (contrato_id, nome_servico)
);

-- 6. Série Histórica Oficial ANP (Diesel S-10 MS)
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

-- Índices de consulta rápida
CREATE INDEX IF NOT EXISTS idx_anp_semana_produto ON public.historico_anp(data_fim_semana DESC, produto, estado);
CREATE INDEX IF NOT EXISTS idx_contratos_cliente ON public.contratos(cliente_id);
CREATE INDEX IF NOT EXISTS idx_servicos_contrato ON public.servicos_contrato(contrato_id);

-- 7. Histórico de Reajustes e Homologações
CREATE TABLE IF NOT EXISTS public.historico_reajustes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contrato_id UUID NOT NULL REFERENCES public.contratos(id) ON DELETE RESTRICT,
    p0_anterior NUMERIC(10, 4) NOT NULL,
    p1_homologado NUMERIC(10, 4) NOT NULL,
    variacao_diesel_perc NUMERIC(8, 4) NOT NULL,
    impacto_tarifa_perc NUMERIC(8, 4) NOT NULL,
    fator_multiplicador NUMERIC(8, 4) NOT NULL, -- Ex: 1.0872
    data_corte_anp DATE NOT NULL,
    data_vigencia_nova DATE NOT NULL,
    aprovado_por_usuario_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    observacoes TEXT,
    homologado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ====================================================================
-- SEED INICIAL (CLIENTE ELDORADO + CONTRATO CASSIANO CASAGRANDE)
-- ====================================================================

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
