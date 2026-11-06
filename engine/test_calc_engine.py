#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
SUÍTE DE TESTES E VALIDAÇÃO MATEMÁTICA DA ENGINE DE CÁLCULO (ETAPA 4)
Testa regras paramétricas, gatilho duplo, arredondamentos e caso Eldorado.
=============================================================================
"""

import sys
import unittest
from datetime import date
from decimal import Decimal
from pathlib import Path

# Ajustar PYTHONPATH
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from engine.calc_engine import CalcEngine, to_decimal
from engine.calc_types import (
    TipoGatilho,
    StatusGatilho,
    ServicoTarifario,
    ParametrosCalculo,
    ResultadoCalculo,
)


class TestCalcEngineUnit(unittest.TestCase):
    """Testes unitários rigorosos do Core Engine de Cálculo Matemático."""

    def setUp(self):
        self.servicos_eldorado = [
            ServicoTarifario(nome_servico="Transporte Prancha", unidade_medida="Km", tarifa_vigente=Decimal("8.62")),
            ServicoTarifario(nome_servico="Transporte Plataforma", unidade_medida="Km", tarifa_vigente=Decimal("6.10"))
        ]

    def test_caso_real_eldorado_com_adicionais_e_fator_1_0872(self):
        """Valida o caso de repactuação real da Eldorado Celulose com fator 1.0872."""
        params = ParametrosCalculo(
            preco_base_p0=Decimal("5.96"),
            preco_apurado_p1=Decimal("7.26"),
            peso_diesel=Decimal("0.3702"),
            tipo_gatilho=TipoGatilho.PONDERADO,
            percentual_gatilho=Decimal("8.00"),
            componentes_adicionais_perc=Decimal("0.6500"),
            fator_customizado=Decimal("1.0872"),
            servicos=self.servicos_eldorado
        )

        res = CalcEngine.calcular_reajuste(params)

        # Verificação do diesel
        self.assertEqual(res.preco_base_p0, Decimal("5.9600"))
        self.assertEqual(res.preco_apurado_p1, Decimal("7.2600"))
        self.assertEqual(res.delta_preco_absoluto, Decimal("1.3000"))
        # Variação bruta: (7.26 - 5.96) / 5.96 = 21.8120805... -> 21.8121%
        self.assertEqual(res.variacao_diesel_bruta_perc, Decimal("21.8121"))

        # Impacto diesel puro: 21.8120805... * 0.3702 = 8.07483... -> 8.0748%
        self.assertEqual(res.impacto_diesel_puro_perc, Decimal("8.0748"))
        self.assertEqual(res.componentes_adicionais_perc, Decimal("0.6500"))

        # Fator acordado sobrescrito
        self.assertEqual(res.fator_atualizacao, Decimal("1.0872"))
        self.assertTrue(res.fator_sobrescrito)

        # Gatilho
        self.assertTrue(res.gatilho_disparado)
        self.assertEqual(res.status_gatilho, StatusGatilho.APTO_REAJUSTE)

        # Tarifas unitárias
        # Prancha: 8.62 * 1.0872 = 9.371664 -> R$ 9.37 (+R$ 0.75, +8.70%)
        prancha = next(s for s in res.servicos_reajustados if s.nome_servico == "Transporte Prancha")
        self.assertEqual(prancha.tarifa_reajustada, Decimal("9.37"))
        self.assertEqual(prancha.delta_tarifa, Decimal("0.75"))
        self.assertEqual(prancha.percentual_reajuste_efetivo, Decimal("8.70"))

        # Plataforma: 6.10 * 1.0872 = 6.63192 -> R$ 6.63 (+R$ 0.53, +8.69%)
        plataforma = next(s for s in res.servicos_reajustados if s.nome_servico == "Transporte Plataforma")
        self.assertEqual(plataforma.tarifa_reajustada, Decimal("6.63"))
        self.assertEqual(plataforma.delta_tarifa, Decimal("0.53"))
        self.assertEqual(plataforma.percentual_reajuste_efetivo, Decimal("8.69"))

    def test_caso_real_eldorado_formula_pura_sem_sobrescrita(self):
        """Valida a fórmula puramente matemática sem fator customizado fixo."""
        params = ParametrosCalculo(
            preco_base_p0=Decimal("5.96"),
            preco_apurado_p1=Decimal("7.26"),
            peso_diesel=Decimal("0.3702"),
            tipo_gatilho=TipoGatilho.PONDERADO,
            percentual_gatilho=Decimal("8.00"),
            componentes_adicionais_perc=Decimal("0.0000"),
            servicos=self.servicos_eldorado
        )

        res = CalcEngine.calcular_reajuste(params)

        # 1 + (8.0748% / 100) = 1.080748... -> 1.0807
        self.assertEqual(res.fator_atualizacao, Decimal("1.0807"))
        self.assertFalse(res.fator_sobrescrito)
        self.assertTrue(res.gatilho_disparado)

        prancha = next(s for s in res.servicos_reajustados if s.nome_servico == "Transporte Prancha")
        # 8.62 * 1.0807 = 9.315634 -> 9.32
        self.assertEqual(prancha.tarifa_reajustada, Decimal("9.32"))

    def test_gatilho_bruto_comportamento(self):
        """Testa acionamento do gatilho configurado como BRUTO."""
        # Cenário 1: Variação de +8.33% (Dispara com gatilho de 8.00%)
        params_apto = ParametrosCalculo(
            preco_base_p0=Decimal("6.00"),
            preco_apurado_p1=Decimal("6.50"),
            peso_diesel=Decimal("0.3702"),
            tipo_gatilho=TipoGatilho.BRUTO,
            percentual_gatilho=Decimal("8.00")
        )
        res_apto = CalcEngine.calcular_reajuste(params_apto)
        self.assertTrue(res_apto.gatilho_disparado)
        self.assertEqual(res_apto.status_gatilho, StatusGatilho.APTO_REAJUSTE)

        # Cenário 2: Variação de +5.00% (Não dispara com gatilho de 8.00%)
        params_normal = ParametrosCalculo(
            preco_base_p0=Decimal("6.00"),
            preco_apurado_p1=Decimal("6.30"),
            peso_diesel=Decimal("0.3702"),
            tipo_gatilho=TipoGatilho.BRUTO,
            percentual_gatilho=Decimal("8.00")
        )
        res_normal = CalcEngine.calcular_reajuste(params_normal)
        self.assertFalse(res_normal.gatilho_disparado)
        self.assertEqual(res_normal.status_gatilho, StatusGatilho.MONITORAMENTO_NORMAL)
        self.assertEqual(res_normal.margem_para_gatilho_perc, Decimal("3.0000"))

    def test_gatilho_ponderado_comportamento(self):
        """Testa acionamento do gatilho no modo PONDERADO (impacto na tarifa)."""
        # Se diesel sobe 10% bruto e peso é 37.02%, impacto na tarifa é 3.702%
        # Com gatilho de 8%, NÃO deve disparar
        params = ParametrosCalculo(
            preco_base_p0=Decimal("6.00"),
            preco_apurado_p1=Decimal("6.60"),
            peso_diesel=Decimal("0.3702"),
            tipo_gatilho=TipoGatilho.PONDERADO,
            percentual_gatilho=Decimal("8.00")
        )
        res = CalcEngine.calcular_reajuste(params)
        self.assertFalse(res.gatilho_disparado)
        self.assertEqual(res.status_gatilho, StatusGatilho.MONITORAMENTO_NORMAL)

        # Se diesel sobe 25% bruto, impacto é 9.255% >= 8% -> DISPARA
        params_alto = ParametrosCalculo(
            preco_base_p0=Decimal("6.00"),
            preco_apurado_p1=Decimal("7.50"),
            peso_diesel=Decimal("0.3702"),
            tipo_gatilho=TipoGatilho.PONDERADO,
            percentual_gatilho=Decimal("8.00")
        )
        res_alto = CalcEngine.calcular_reajuste(params_alto)
        self.assertTrue(res_alto.gatilho_disparado)
        self.assertEqual(res_alto.status_gatilho, StatusGatilho.APTO_REAJUSTE)

    def test_revisao_para_baixo_queda_diesel(self):
        """Testa o cenário contratual de revisão negativa das tarifas."""
        params_queda = ParametrosCalculo(
            preco_base_p0=Decimal("6.00"),
            preco_apurado_p1=Decimal("5.00"), # Queda de -16.6667%
            peso_diesel=Decimal("0.3702"),
            tipo_gatilho=TipoGatilho.BRUTO,
            percentual_gatilho=Decimal("8.00"),
            servicos=self.servicos_eldorado
        )
        res = CalcEngine.calcular_reajuste(params_queda)
        self.assertTrue(res.gatilho_disparado)
        self.assertEqual(res.status_gatilho, StatusGatilho.REVISAO_PARA_BAIXO)
        self.assertLess(res.fator_atualizacao, Decimal("1.0000"))

        prancha = next(s for s in res.servicos_reajustados if s.nome_servico == "Transporte Prancha")
        self.assertLess(prancha.tarifa_reajustada, prancha.tarifa_vigente)

    def test_homologacao_local_virada_dinamica_p0_p1(self):
        """Testa a transação de homologação: atualização de tarifas e virada P0 -> P1."""
        servicos = [
            ServicoTarifario(nome_servico="Transporte Prancha", unidade_medida="Km", tarifa_vigente=Decimal("8.62")),
            ServicoTarifario(nome_servico="Transporte Plataforma", unidade_medida="Km", tarifa_vigente=Decimal("6.10"))
        ]

        homolog = CalcEngine.homologar_reajuste_local(
            contrato_id="contrato-uuid-1234",
            codigo_contrato="CAS-ELD-01",
            preco_base_p0=Decimal("5.96"),
            preco_apurado_p1=Decimal("7.26"),
            peso_diesel=Decimal("0.3702"),
            servicos=servicos,
            data_corte_anp=date(2026, 3, 28),
            data_vigencia_nova=date(2026, 4, 1),
            fator_customizado=Decimal("1.0872"),
            aprovado_por="GESTOR_CASAGRANDE"
        )

        self.assertTrue(homolog.sucesso)
        self.assertEqual(homolog.p0_anterior, Decimal("5.9600"))
        self.assertEqual(homolog.p1_novo_p0, Decimal("7.2600"))
        self.assertEqual(homolog.fator_aplicado, Decimal("1.0872"))
        self.assertEqual(homolog.servicos_atualizados_qtd, 2)

        # Verificar se as instâncias originais dos serviços foram atualizadas em base
        prancha = next(s for s in servicos if s.nome_servico == "Transporte Prancha")
        self.assertEqual(prancha.tarifa_vigente, Decimal("9.37"))

        plataforma = next(s for s in servicos if s.nome_servico == "Transporte Plataforma")
        self.assertEqual(plataforma.tarifa_vigente, Decimal("6.63"))

    def test_geracao_memoria_calculo_espelho_documento(self):
        """Valida que a memória de cálculo gerada possui todos os campos contratuais formais."""
        params = ParametrosCalculo(
            preco_base_p0=Decimal("5.96"),
            preco_apurado_p1=Decimal("7.26"),
            peso_diesel=Decimal("0.3702"),
            tipo_gatilho=TipoGatilho.PONDERADO,
            percentual_gatilho=Decimal("8.00"),
            componentes_adicionais_perc=Decimal("0.6500"),
            fator_customizado=Decimal("1.0872"),
            servicos=self.servicos_eldorado
        )
        res = CalcEngine.calcular_reajuste(params)

        contrato_info = {
            "cliente_nome": "Eldorado Brasil",
            "cliente_razao_social": "Eldorado Brasil Celulose S.A.",
            "transportadora_nome": "Cassiano Casagrande Locações e Transportes Ltda.",
            "codigo_contrato": "4600004921",
            "objeto": "Transporte Florestal (Prancha e Plataforma)",
            "data_base_p0": "2025-06-30",
            "data_corte_p1": "2026-03-28",
            "data_vigencia_nova": "2026-04-01"
        }

        semanas = [
            {"data": "2026-03-07", "preco": 6.05},
            {"data": "2026-03-14", "preco": 6.49},
            {"data": "2026-03-21", "preco": 6.90},
            {"data": "2026-03-28", "preco": 7.26}
        ]

        doc = CalcEngine.gerar_memoria_calculo_espelho(contrato_info, res, semanas, data_emissao=date(2026, 3, 29))

        self.assertIn("Memória de Cálculo", doc["titulo"])
        self.assertEqual(doc["partes"]["codigo_contrato"], "4600004921")
        self.assertEqual(doc["formula_parametrica"]["fator_atualizacao_final"], 1.0872)
        self.assertEqual(len(doc["quadro_tarifas"]), 2)
        self.assertEqual(doc["quadro_tarifas"][0]["tarifa_reajustada"], 9.37)
        self.assertEqual(doc["quadro_tarifas"][1]["tarifa_reajustada"], 6.63)
        self.assertTrue(doc["status_homologacao"]["gatilho_atingido"])

    def test_matriz_sensibilidade_consistencia(self):
        """Valida que a matriz de sensibilidade é monotônica crescente com a variação do diesel."""
        matriz = CalcEngine.gerar_tabela_sensibilidade(
            preco_base_p0=Decimal("5.96"),
            peso_diesel=Decimal("0.3702"),
            servicos=self.servicos_eldorado,
            cenarios_percentuais=[-10.0, 0.0, 10.0, 20.0, 30.0]
        )

        self.assertEqual(len(matriz), 5)
        # Fatores devem ser estritamente crescentes
        fatores = [m["fator_multiplicador"] for m in matriz]
        self.assertTrue(all(x < y for x, y in zip(fatores, fatores[1:])))

        # Na variação 0%, o fator deve ser 1.0000 e as tarifas inalteradas
        cenario_zero = next(m for m in matriz if m["variacao_diesel_perc"] == 0.0)
        self.assertEqual(cenario_zero["fator_multiplicador"], 1.0000)
        self.assertEqual(cenario_zero["tarifas"]["Transporte Prancha"]["reajustada"], 8.62)

    def test_validacao_p0_zero_ou_negativo_lanca_excecao(self):
        """Garante tratamento de erro se P0 for nulo ou zero."""
        params_zero = ParametrosCalculo(
            preco_base_p0=Decimal("0.00"),
            preco_apurado_p1=Decimal("7.26"),
            peso_diesel=Decimal("0.3702")
        )
        with self.assertRaises(ValueError):
            CalcEngine.calcular_reajuste(params_zero)


if __name__ == "__main__":
    unittest.main()
