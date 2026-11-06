/**
 * =============================================================================
 * SISTEMA RETROATIVO AUTOMÁTICO - CORE ENGINE DE CÁLCULO TARIFÁRIO (TYPESCRIPT)
 * Cliente Piloto: Eldorado Brasil Celulose | Operador: Casagrande Locações
 * =============================================================================
 */

import {
  TipoGatilho,
  StatusGatilho,
  ServicoTarifario,
  ParametrosCalculo,
  ResultadoCalculo,
  CenarioSensibilidade,
  MemoriaCalculoEspelho
} from './calc_types';

/**
 * Arredondamento numérico seguro padrão financeiro (Half Up).
 */
export function roundTo(num: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round((num + Number.EPSILON) * factor) / factor;
}

export class CalcEngine {
  /**
   * Executa a fórmula paramétrica e a verificação do gatilho duplo.
   */
  public static calcularReajuste(params: ParametrosCalculo): ResultadoCalculo {
    const p0 = Number(params.preco_base_p0);
    const p1 = Number(params.preco_apurado_p1);
    const pesoDiesel = Number(params.peso_diesel);
    const tipoGatilho = params.tipo_gatilho || 'BRUTO';
    const percentualGatilho = params.percentual_gatilho !== undefined ? Number(params.percentual_gatilho) : 8.0;
    const componentesAdicionais = params.componentes_adicionais_perc !== undefined ? Number(params.componentes_adicionais_perc) : 0.0;
    const servicos = params.servicos || [];

    if (p0 <= 0) {
      throw new Error(`Preço base P0 deve ser maior que zero. Recebido: ${p0}`);
    }

    // 1. Delta Absoluto e Variação Bruta (%)
    const deltaPrecoAbsoluto = roundTo(p1 - p0, 4);
    const variacaoBrutaRaw = ((p1 - p0) / p0) * 100;
    const variacaoBrutaPerc = roundTo(variacaoBrutaRaw, 4);

    // 2. Impacto Ponderado do Combustível (%)
    const impactoDieselRaw = variacaoBrutaRaw * pesoDiesel;
    const impactoDieselPuroPerc = roundTo(impactoDieselRaw, 4);

    // 3. Variação Total Ponderada (%)
    const variacaoTotalRaw = impactoDieselRaw + componentesAdicionais;
    const variacaoTotalPonderadaPerc = roundTo(variacaoTotalRaw, 4);

    // 4. Fator Multiplicador
    let fatorAtualizacao: number;
    let fatorSobrescrito = false;

    if (params.fator_customizado && params.fator_customizado > 0) {
      fatorAtualizacao = roundTo(params.fator_customizado, 4);
      fatorSobrescrito = true;
    } else {
      const fatorRaw = 1 + (variacaoTotalRaw / 100);
      fatorAtualizacao = roundTo(fatorRaw, 4);
    }

    // 5. Avaliação do Gatilho Contratual
    const metricaAvaliacao = tipoGatilho === 'BRUTO' ? variacaoBrutaPerc : variacaoTotalPonderadaPerc;

    let statusGatilho: StatusGatilho;
    let gatilhoDisparado = false;

    if (metricaAvaliacao >= percentualGatilho) {
      statusGatilho = 'APTO_REAJUSTE';
      gatilhoDisparado = true;
    } else if (metricaAvaliacao <= -percentualGatilho) {
      statusGatilho = 'REVISAO_PARA_BAIXO';
      gatilhoDisparado = true;
    } else {
      statusGatilho = 'MONITORAMENTO_NORMAL';
      gatilhoDisparado = false;
    }

    const margemGatilho = roundTo(percentualGatilho - metricaAvaliacao, 4);

    // 6. Recalcular Tarifas Unitárias
    const servicosReajustados: ServicoTarifario[] = servicos.map(s => {
      const tarifaVigente = roundTo(s.tarifa_vigente, 2);
      const tarifaReajustada = roundTo(tarifaVigente * fatorAtualizacao, 2);
      const deltaTarifa = roundTo(tarifaReajustada - tarifaVigente, 2);
      const percEfetivo = tarifaVigente > 0 ? roundTo((deltaTarifa / tarifaVigente) * 100, 2) : 0;

      return {
        id: s.id,
        nome_servico: s.nome_servico,
        unidade_medida: s.unidade_medida,
        tarifa_vigente: tarifaVigente,
        tarifa_reajustada: tarifaReajustada,
        delta_tarifa: deltaTarifa,
        percentual_reajuste_efetivo: percEfetivo
      };
    });

    return {
      preco_base_p0: roundTo(p0, 4),
      preco_apurado_p1: roundTo(p1, 4),
      delta_preco_absoluto: deltaPrecoAbsoluto,
      variacao_diesel_bruta_perc: variacaoBrutaPerc,
      peso_diesel_perc: roundTo(pesoDiesel * 100, 2),
      impacto_diesel_puro_perc: impactoDieselPuroPerc,
      componentes_adicionais_perc: roundTo(componentesAdicionais, 4),
      variacao_total_ponderada_perc: variacaoTotalPonderadaPerc,
      fator_atualizacao: fatorAtualizacao,
      fator_sobrescrito: fatorSobrescrito,
      tipo_gatilho: tipoGatilho,
      percentual_gatilho: roundTo(percentualGatilho, 4),
      gatilho_disparado: gatilhoDisparado,
      status_gatilho: statusGatilho,
      margem_para_gatilho_perc: margemGatilho,
      servicos_reajustados: servicosReajustados
    };
  }

  /**
   * Gera a matriz de simulação de sensibilidade para múltiplos cenários de diesel.
   */
  public static gerarTabelaSensibilidade(
    precoBaseP0: number,
    pesoDiesel: number,
    servicos: ServicoTarifario[],
    componentesAdicionais = 0,
    cenariosPercentuais = [-10.0, -5.0, 0.0, 5.0, 8.0, 10.0, 15.0, 21.8121, 30.0]
  ): CenarioSensibilidade[] {
    return cenariosPercentuais.map(deltaPerc => {
      const p1Simulado = precoBaseP0 * (1 + deltaPerc / 100);
      const res = this.calcularReajuste({
        preco_base_p0: precoBaseP0,
        preco_apurado_p1: p1Simulado,
        peso_diesel: pesoDiesel,
        componentes_adicionais_perc: componentesAdicionais,
        servicos: servicos
      });

      const tarifas: Record<string, { anterior: number; reajustada: number; delta: number }> = {};
      for (const s of res.servicos_reajustados) {
        tarifas[s.nome_servico] = {
          anterior: s.tarifa_vigente,
          reajustada: s.tarifa_reajustada ?? 0,
          delta: s.delta_tarifa ?? 0
        };
      }

      return {
        variacao_diesel_perc: deltaPerc,
        p1_simulado: roundTo(p1Simulado, 4),
        impacto_tarifa_perc: res.variacao_total_ponderada_perc,
        fator_multiplicador: res.fator_atualizacao,
        status_gatilho: res.status_gatilho,
        tarifas
      };
    });
  }

  /**
   * Gera o espelho da memória de cálculo formal da Eldorado.
   */
  public static gerarMemoriaCalculoEspelho(
    contratoInfo: Record<string, any>,
    resultado: ResultadoCalculo,
    historicoSemanas: Array<{ data: string; preco: number }> = [],
    dataEmissao?: string
  ): MemoriaCalculoEspelho {
    const emissao = dataEmissao || new Date().toISOString().split('T')[0];

    const quadroComponentes = [
      {
        componente: 'Diesel S-10 MS',
        peso_contratual: resultado.peso_diesel_perc / 100,
        periodo_apuracao: contratoInfo.periodo_apuracao || 'ANP Semanal',
        total_variacao: resultado.variacao_diesel_bruta_perc / 100,
        peso_fp: resultado.peso_diesel_perc / 100,
        percentual_sobre_precos: resultado.impacto_diesel_puro_perc / 100
      }
    ];

    if (resultado.componentes_adicionais_perc > 0) {
      quadroComponentes.push({
        componente: 'Adicionais Operacionais (Arla 32 / Lubrificantes)',
        peso_contratual: 0.0,
        periodo_apuracao: 'Contratual Acordado',
        total_variacao: resultado.componentes_adicionais_perc / 100,
        peso_fp: 1.0,
        percentual_sobre_precos: resultado.componentes_adicionais_perc / 100
      });
    }

    return {
      titulo: `Memória de Cálculo - Atualização de Preços (${contratoInfo.cliente_nome || 'Eldorado Brasil'})`,
      documento_numero: `MC-${emissao.replace(/-/g, '').slice(0, 6)}-${contratoInfo.codigo_contrato || 'CAS-ELD'}`,
      data_emissao: emissao,
      partes: {
        contratante: contratoInfo.cliente_razao_social || 'Eldorado Brasil Celulose S.A.',
        contratada: contratoInfo.transportadora_nome || 'Cassiano Casagrande Locações e Transportes Ltda.',
        codigo_contrato: contratoInfo.codigo_contrato || '4600004921',
        objeto: contratoInfo.objeto || 'Transporte e Logística Florestal Rodoviária'
      },
      formula_parametrica: {
        equacao_explicativa: 'Fator = 1 + (Var_Combustivel * Peso_Diesel) + Componentes_Auxiliares',
        peso_diesel: resultado.peso_diesel_perc / 100,
        p0_data_base: contratoInfo.data_base_p0 || '2025-06-30',
        p0_valor: resultado.preco_base_p0,
        p1_data_corte: contratoInfo.data_corte_p1 || '2026-03-28',
        p1_valor: resultado.preco_apurado_p1,
        variacao_bruta_diesel_perc: resultado.variacao_diesel_bruta_perc,
        impacto_ponderado_diesel_perc: resultado.impacto_diesel_puro_perc,
        componentes_adicionais_perc: resultado.componentes_adicionais_perc,
        soma_variacao_ponderada_perc: resultado.variacao_total_ponderada_perc,
        fator_atualizacao_final: resultado.fator_atualizacao,
        fator_sobrescrito: resultado.fator_sobrescrito
      },
      quadro_componentes: quadroComponentes,
      quadro_tarifas: resultado.servicos_reajustados.map(s => ({
        operacao: s.nome_servico,
        unidade: s.unidade_medida,
        tarifa_anterior: s.tarifa_vigente,
        tarifa_reajustada: s.tarifa_reajustada || 0,
        delta_absoluto: s.delta_tarifa || 0,
        variacao_efetiva_perc: s.percentual_reajuste_efetivo || 0
      })),
      vigencia_novas_tarifas: contratoInfo.data_vigencia_nova || '2026-04-01',
      serie_anp_semanas: historicoSemanas,
      status_homologacao: {
        gatilho_atingido: resultado.gatilho_disparado,
        status: resultado.status_gatilho,
        mensagem_conclusao: resultado.gatilho_disparado
          ? `A variação apurada de ${resultado.variacao_total_ponderada_perc.toFixed(2)}% supera a barreira contratual de ${resultado.percentual_gatilho.toFixed(2)}%, habilitando a aplicação do fator de ${resultado.fator_atualizacao} a partir de ${contratoInfo.data_vigencia_nova || '01/04/2026'}.`
          : `A variação apurada (${resultado.variacao_total_ponderada_perc.toFixed(2)}%) não atingiu a barreira contratual de ${resultado.percentual_gatilho.toFixed(2)}%. Tarifas inalteradas.`
      }
    };
  }
}
