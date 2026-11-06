/**
 * =============================================================================
 * SISTEMA RETROATIVO AUTOMÁTICO - ENGINE DE CÁLCULO TARIFÁRIO (TYPESCRIPT)
 * Tipos e Interfaces (calc_types.ts)
 * =============================================================================
 */

export type TipoGatilho = 'BRUTO' | 'PONDERADO';

export type StatusGatilho = 'APTO_REAJUSTE' | 'REVISAO_PARA_BAIXO' | 'MONITORAMENTO_NORMAL';

export interface ServicoTarifario {
  id?: string;
  nome_servico: string;
  unidade_medida: string;
  tarifa_vigente: number;
  tarifa_reajustada?: number;
  delta_tarifa?: number;
  percentual_reajuste_efetivo?: number;
}

export interface ParametrosCalculo {
  preco_base_p0: number;
  preco_apurado_p1: number;
  peso_diesel: number; // Ex: 0.3702 para 37.02%
  tipo_gatilho?: TipoGatilho;
  percentual_gatilho?: number; // Ex: 8.00 para 8%
  componentes_adicionais_perc?: number; // Ex: 0.65 para +0.65%
  fator_customizado?: number;
  data_base_p0?: string;
  data_corte_p1?: string;
  servicos?: ServicoTarifario[];
}

export interface ResultadoCalculo {
  preco_base_p0: number;
  preco_apurado_p1: number;
  delta_preco_absoluto: number;
  variacao_diesel_bruta_perc: number;
  peso_diesel_perc: number;
  impacto_diesel_puro_perc: number;
  componentes_adicionais_perc: number;
  variacao_total_ponderada_perc: number;
  fator_atualizacao: number;
  fator_sobrescrito: boolean;
  tipo_gatilho: TipoGatilho;
  percentual_gatilho: number;
  gatilho_disparado: boolean;
  status_gatilho: StatusGatilho;
  margem_para_gatilho_perc: number;
  servicos_reajustados: ServicoTarifario[];
}

export interface CenarioSensibilidade {
  variacao_diesel_perc: number;
  p1_simulado: number;
  impacto_tarifa_perc: number;
  fator_multiplicador: number;
  status_gatilho: StatusGatilho;
  tarifas: Record<string, { anterior: number; reajustada: number; delta: number }>;
}

export interface MemoriaCalculoEspelho {
  titulo: string;
  documento_numero: string;
  data_emissao: string;
  partes: {
    contratante: string;
    contratada: string;
    codigo_contrato: string;
    objeto: string;
  };
  formula_parametrica: {
    equacao_explicativa: string;
    peso_diesel: number;
    p0_data_base: string;
    p0_valor: number;
    p1_data_corte: string;
    p1_valor: number;
    variacao_bruta_diesel_perc: number;
    impacto_ponderado_diesel_perc: number;
    componentes_adicionais_perc: number;
    soma_variacao_ponderada_perc: number;
    fator_atualizacao_final: number;
    fator_sobrescrito: boolean;
  };
  quadro_componentes: Array<{
    componente: string;
    peso_contratual: number;
    periodo_apuracao: string;
    total_variacao: number;
    peso_fp: number;
    percentual_sobre_precos: number;
  }>;
  quadro_tarifas: Array<{
    operacao: string;
    unidade: string;
    tarifa_anterior: number;
    tarifa_reajustada: number;
    delta_absoluto: number;
    variacao_efetiva_perc: number;
  }>;
  vigencia_novas_tarifas: string;
  serie_anp_semanas: Array<{
    data: string;
    preco: number;
  }>;
  status_homologacao: {
    gatilho_atingido: boolean;
    status: StatusGatilho;
    mensagem_conclusao: string;
  };
}
