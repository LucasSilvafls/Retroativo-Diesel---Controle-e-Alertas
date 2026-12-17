/**
 * =============================================================================
 * SUÍTE DE TESTES UNITÁRIOS DA ENGINE EM JAVASCRIPT / TYPESCRIPT
 * Executa sob o Node.js v24 nativo com node:test
 * =============================================================================
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createJiti } from 'jiti';

// Importa a engine canônica em TypeScript (fonte única sem duplicação .js)
const jiti = createJiti(import.meta.url);
const { CalcEngine } = await jiti.import('./calc_engine.ts');

describe('CalcEngine (JavaScript / TypeScript)', () => {
  const servicosEldorado = [
    { nome_servico: 'Transporte Prancha', unidade_medida: 'Km', tarifa_vigente: 8.62 },
    { nome_servico: 'Transporte Plataforma', unidade_medida: 'Km', tarifa_vigente: 6.10 }
  ];

  test('Caso Real Eldorado com Fator Acordado 1.0872', () => {
    const res = CalcEngine.calcularReajuste({
      preco_base_p0: 5.96,
      preco_apurado_p1: 7.26,
      peso_diesel: 0.3702,
      tipo_gatilho: 'PONDERADO',
      percentual_gatilho: 8.0,
      fator_customizado: 1.0872,
      servicos: servicosEldorado
    });

    assert.equal(res.preco_base_p0, 5.96);
    assert.equal(res.preco_apurado_p1, 7.26);
    assert.equal(res.delta_preco_absoluto, 1.30);
    assert.equal(res.variacao_diesel_bruta_perc, 21.8121);
    assert.equal(res.impacto_diesel_puro_perc, 8.0748);
    assert.equal(res.fator_atualizacao, 1.0872);
    assert.equal(res.fator_sobrescrito, true);
    assert.equal(res.gatilho_disparado, true);
    assert.equal(res.status_gatilho, 'APTO_REAJUSTE');

    // Tarifas
    const prancha = res.servicos_reajustados.find(s => s.nome_servico === 'Transporte Prancha');
    assert.equal(prancha.tarifa_reajustada, 9.37);
    assert.equal(prancha.delta_tarifa, 0.75);

    const plataforma = res.servicos_reajustados.find(s => s.nome_servico === 'Transporte Plataforma');
    assert.equal(plataforma.tarifa_reajustada, 6.63);
    assert.equal(plataforma.delta_tarifa, 0.53);
  });

  test('Fórmula Pura sem Fator Sobrescrito', () => {
    const res = CalcEngine.calcularReajuste({
      preco_base_p0: 5.96,
      preco_apurado_p1: 7.26,
      peso_diesel: 0.3702,
      tipo_gatilho: 'PONDERADO',
      percentual_gatilho: 8.0,
      servicos: servicosEldorado
    });

    assert.equal(res.fator_atualizacao, 1.0807);
    assert.equal(res.fator_sobrescrito, false);
    assert.equal(res.gatilho_disparado, true);
  });

  test('Gatilho Bruto Apto vs Normal', () => {
    const apto = CalcEngine.calcularReajuste({
      preco_base_p0: 6.0,
      preco_apurado_p1: 6.5,
      peso_diesel: 0.3702,
      tipo_gatilho: 'BRUTO',
      percentual_gatilho: 8.0
    });
    assert.equal(apto.gatilho_disparado, true);
    assert.equal(apto.status_gatilho, 'APTO_REAJUSTE');

    const normal = CalcEngine.calcularReajuste({
      preco_base_p0: 6.0,
      preco_apurado_p1: 6.3,
      peso_diesel: 0.3702,
      tipo_gatilho: 'BRUTO',
      percentual_gatilho: 8.0
    });
    assert.equal(normal.gatilho_disparado, false);
    assert.equal(normal.status_gatilho, 'MONITORAMENTO_NORMAL');
  });

  test('Revisão Negativa (Queda de Preço)', () => {
    const queda = CalcEngine.calcularReajuste({
      preco_base_p0: 6.0,
      preco_apurado_p1: 5.0,
      peso_diesel: 0.3702,
      tipo_gatilho: 'BRUTO',
      percentual_gatilho: 8.0
    });
    assert.equal(queda.gatilho_disparado, true);
    assert.equal(queda.status_gatilho, 'REVISAO_PARA_BAIXO');
    assert.ok(queda.fator_atualizacao < 1.0);
  });

  test('Matriz de Sensibilidade e Monotonicidade', () => {
    const matriz = CalcEngine.gerarTabelaSensibilidade(5.96, 0.3702, servicosEldorado, 0, [-10, 0, 10, 20]);
    assert.equal(matriz.length, 4);
    assert.ok(matriz[0].fator_multiplicador < matriz[1].fator_multiplicador);
    assert.ok(matriz[1].fator_multiplicador < matriz[2].fator_multiplicador);
    assert.ok(matriz[2].fator_multiplicador < matriz[3].fator_multiplicador);
  });

  test('Memória de Cálculo Espelho Formal', () => {
    const res = CalcEngine.calcularReajuste({
      preco_base_p0: 5.96,
      preco_apurado_p1: 7.26,
      peso_diesel: 0.3702,
      fator_customizado: 1.0872,
      servicos: servicosEldorado
    });
    const doc = CalcEngine.gerarMemoriaCalculoEspelho(
      { cliente_nome: 'Eldorado Brasil', codigo_contrato: '4600004921' },
      res
    );
    assert.ok(doc.titulo.includes('Eldorado Brasil'));
    assert.equal(doc.quadro_tarifas.length, 2);
    assert.equal(doc.status_homologacao.gatilho_atingido, true);
  });
});
