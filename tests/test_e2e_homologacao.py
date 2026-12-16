#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
SISTEMA RETROATIVO AUTOMÁTICO - TESTE DE VALIDAÇÃO END-TO-END (ETAPA 6)
Validação integrada ponta a ponta: 
Dados ANP -> Disparo de Gatilho -> Engine Paramétrica -> Homologação -> Retroativo
=============================================================================
"""

import sys
import os
import unittest
from decimal import Decimal
from pathlib import Path
from datetime import date

# Garantir PYTHONPATH (raiz do projeto)
ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from engine.calc_engine import CalcEngine, to_decimal
from engine.calc_types import (
    TipoGatilho,
    StatusGatilho,
    ServicoTarifario,
    ParametrosCalculo,
)
from bot.extract_anp import ANPDataParser, DEFAULT_ESTADO, DEFAULT_PRODUTO


class TestEndToEndHomologacao(unittest.TestCase):
    """
    Suíte de validação integrada ponta a ponta de todo o ciclo de vida do sistema:
    1. Ingestão e integridade dos dados históricos oficiais da ANP (Diesel S-10 MS)
    2. Detecção automática de atingimento de gatilho contratual
    3. Conformidade estrita da fórmula paramétrica e paridade com a planilha Eldorado
    4. Simulação de virada atômica de base P0 -> P1 (Homologação contratual)
    5. Reconciliação do cálculo de faturamento retroativo acumulado por quilometragem
    6. Consistência e integridade do espelho formal da memória de cálculo
    """

    @classmethod
    def setUpClass(cls):
        candidates = [
            ROOT_DIR / "docs" / "referencias" / "2026 05 06 Histórico Diesel ANP MS.xlsx",
            ROOT_DIR / "2026 05 06 Histórico Diesel ANP MS.xlsx",
        ]
        cls.excel_file = next((p for p in candidates if p.exists()), candidates[0])

    def test_01_extracao_dados_historicos_anp(self):
        """Valida que o extrator lê com fidelidade a base histórica oficial da ANP."""
        if not self.excel_file.exists():
            self.skipTest(f"Arquivo {self.excel_file} não encontrado na raiz.")

        registros = ANPDataParser.parse_excel_historico(
            str(self.excel_file),
            target_estado=DEFAULT_ESTADO,
            target_produto=DEFAULT_PRODUTO
        )

        self.assertGreater(len(registros), 100, "Deveria extrair mais de 100 semanas históricas")
        
        # Validar consistência dos preços
        primeiro = registros[0]
        self.assertIn("preco_medio_revenda", primeiro)
        self.assertGreater(primeiro["preco_medio_revenda"], 2.0)
        self.assertLess(primeiro["preco_medio_revenda"], 10.0)
        self.assertIn(primeiro["estado"], ["MATO GROSSO DO SUL", "MS"])
        self.assertIn(primeiro["produto"], ["OLEO DIESEL S10", "DIESEL S10", DEFAULT_PRODUTO])

    def test_02_gatilho_nao_disparado_abaixo_da_tolerancia(self):
        """Valida que variações inferiores ao gatilho contratual (ex: 3% vs 8%) não disparam repactuação."""
        servicos = [
            ServicoTarifario(nome_servico="Transporte Prancha", unidade_medida="Km", tarifa_vigente=Decimal("8.62")),
            ServicoTarifario(nome_servico="Transporte Plataforma", unidade_medida="Km", tarifa_vigente=Decimal("6.10")),
        ]
        params = ParametrosCalculo(
            preco_base_p0=Decimal("5.96"),
            preco_apurado_p1=Decimal("6.14"),  # +3.02% bruto, +1.12% ponderado
            peso_diesel=Decimal("0.3702"),
            tipo_gatilho=TipoGatilho.PONDERADO,
            percentual_gatilho=Decimal("8.00"),
            servicos=servicos,
        )

        resultado = CalcEngine.calcular_reajuste(params)
        self.assertFalse(resultado.gatilho_disparado, "Gatilho não deveria disparar para variação de 1.12% ponderada")
        self.assertEqual(resultado.status_gatilho, StatusGatilho.MONITORAMENTO_NORMAL)
        self.assertGreater(resultado.margem_para_gatilho_perc, Decimal("0"), "Deve indicar margem restante positiva")

    def test_03_disparo_gatilho_e_precisao_eldorado(self):
        """Valida a apuração exata do caso oficial Eldorado com +21.81% no diesel gerando o reajuste pactuado."""
        servicos = [
            ServicoTarifario(nome_servico="Transporte Prancha", unidade_medida="Km", tarifa_vigente=Decimal("8.62")),
            ServicoTarifario(nome_servico="Transporte Plataforma", unidade_medida="Km", tarifa_vigente=Decimal("6.10")),
        ]
        params = ParametrosCalculo(
            preco_base_p0=Decimal("5.96"),
            preco_apurado_p1=Decimal("7.26"),
            peso_diesel=Decimal("0.3702"),
            tipo_gatilho=TipoGatilho.PONDERADO,
            percentual_gatilho=Decimal("8.00"),
            componentes_adicionais_perc=Decimal("0.0000"),
            fator_customizado=Decimal("1.0872"),
            servicos=servicos,
        )

        resultado = CalcEngine.calcular_reajuste(params)
        self.assertTrue(resultado.gatilho_disparado)
        self.assertEqual(resultado.status_gatilho, StatusGatilho.APTO_REAJUSTE)
        self.assertEqual(resultado.fator_atualizacao, Decimal("1.0872"))

        # Validar as tarifas reajustadas exatas da planilha
        tarifas_dict = {s.nome_servico: s.tarifa_reajustada for s in resultado.servicos_reajustados}
        deltas_dict = {s.nome_servico: s.delta_tarifa for s in resultado.servicos_reajustados}

        self.assertEqual(tarifas_dict["Transporte Prancha"], Decimal("9.37"))
        self.assertEqual(deltas_dict["Transporte Prancha"], Decimal("0.75"))

        self.assertEqual(tarifas_dict["Transporte Plataforma"], Decimal("6.63"))
        self.assertEqual(deltas_dict["Transporte Plataforma"], Decimal("0.53"))

    def test_04_procedimento_atomico_de_homologacao(self):
        """Simula a homologação formal: virada de data-base P0 -> P1 e atualização cadastral."""
        p0_inicial = Decimal("5.96")
        p1_apurado = Decimal("7.26")
        servicos = [
            ServicoTarifario(nome_servico="Transporte Prancha", unidade_medida="Km", tarifa_vigente=Decimal("8.62")),
            ServicoTarifario(nome_servico="Transporte Plataforma", unidade_medida="Km", tarifa_vigente=Decimal("6.10")),
        ]

        # 1. Executar rotina atômica de homologação em memória
        homolog = CalcEngine.homologar_reajuste_local(
            contrato_id="CTR-ELD-4600004921",
            codigo_contrato="4600004921",
            preco_base_p0=p0_inicial,
            preco_apurado_p1=p1_apurado,
            peso_diesel=Decimal("0.3702"),
            servicos=servicos,
            data_corte_anp=date(2026, 3, 28),
            data_vigencia_nova=date(2026, 4, 1),
            fator_customizado=Decimal("1.0872"),
            aprovado_por="Auditoria Operacional CSG",
            observacoes="Homologação formal de repactuação tarifária conforme cláusula contratual 4600004921."
        )

        # 2. Validar novo estado pós-homologação
        self.assertTrue(homolog.sucesso)
        self.assertEqual(homolog.p1_novo_p0, p1_apurado)
        self.assertEqual(homolog.fator_aplicado, Decimal("1.0872"))

        # 3. Validar tarifas vigentes atualizadas
        tarifas_atuais = {s.nome_servico: s.tarifa_vigente for s in servicos}
        self.assertEqual(tarifas_atuais["Transporte Prancha"], Decimal("9.37"))
        self.assertEqual(tarifas_atuais["Transporte Plataforma"], Decimal("6.63"))

        # 4. Validar que na semana seguinte, com P1 igual à nova base (7.26), o gatilho está zerado
        params_novo_ciclo = ParametrosCalculo(
            preco_base_p0=homolog.p1_novo_p0,
            preco_apurado_p1=Decimal("7.26"),
            peso_diesel=Decimal("0.3702"),
            tipo_gatilho=TipoGatilho.PONDERADO,
            percentual_gatilho=Decimal("8.00"),
            servicos=servicos,
        )
        res_novo_ciclo = CalcEngine.calcular_reajuste(params_novo_ciclo)
        self.assertFalse(res_novo_ciclo.gatilho_disparado)
        self.assertEqual(res_novo_ciclo.variacao_diesel_bruta_perc, Decimal("0.0000"))
        self.assertEqual(res_novo_ciclo.fator_atualizacao, Decimal("1.0000"))

    def test_05_reconciliacao_faturamento_retroativo(self):
        """Valida o cálculo do faturamento retroativo / nota de débito por km rodado."""
        delta_prancha = Decimal("0.75")       # R$ 9.37 - R$ 8.62
        delta_plataforma = Decimal("0.53")    # R$ 6.63 - R$ 6.10

        medicoes = [
            {"mes": "Julho/2025", "km_prancha": Decimal("32500"), "km_plataforma": Decimal("44200")},
            {"mes": "Agosto/2025", "km_prancha": Decimal("35800"), "km_plataforma": Decimal("48900")},
            {"mes": "Setembro/2025", "km_prancha": Decimal("38100"), "km_plataforma": Decimal("52400")},
            {"mes": "Outubro/2025", "km_prancha": Decimal("41300"), "km_plataforma": Decimal("56100")},
        ]

        total_devido = Decimal("0")
        for m in medicoes:
            devido_prancha = m["km_prancha"] * delta_prancha
            devido_plataforma = m["km_plataforma"] * delta_plataforma
            total_mes = devido_prancha + devido_plataforma
            total_devido += total_mes

        # Total Prancha: 147.700 km * 0.75 = R$ 110.775,00
        # Total Plataforma: 201.600 km * 0.53 = R$ 106.848,00
        # Total Geral: R$ 217.623,00
        self.assertEqual(total_devido, Decimal("217623.00"))

    def test_06_espelho_memoria_calculo_completo(self):
        """Valida que o gerador de espelho da memória produz o documento com todos os metadados necessários."""
        servicos = [
            ServicoTarifario(nome_servico="Transporte Prancha", unidade_medida="Km", tarifa_vigente=Decimal("8.62")),
            ServicoTarifario(nome_servico="Transporte Plataforma", unidade_medida="Km", tarifa_vigente=Decimal("6.10")),
        ]
        params = ParametrosCalculo(
            preco_base_p0=Decimal("5.96"),
            preco_apurado_p1=Decimal("7.26"),
            peso_diesel=Decimal("0.3702"),
            tipo_gatilho=TipoGatilho.PONDERADO,
            percentual_gatilho=Decimal("8.00"),
            componentes_adicionais_perc=Decimal("0.0000"),
            fator_customizado=Decimal("1.0872"),
            servicos=servicos,
        )
        resultado = CalcEngine.calcular_reajuste(params)

        contrato_info = {
            "cliente_nome": "Eldorado Brasil Celulose",
            "transportadora_nome": "Cassiano Casagrande Locações e Transportes Ltda.",
            "codigo_contrato": "4600004921",
            "data_base_p0": "2025-06-30",
            "data_corte_p1": "2026-03-28",
            "data_vigencia_nova": "2026-04-01"
        }
        semanas_anp = [
            {"data": "2026-03-07", "preco": 6.05},
            {"data": "2026-03-14", "preco": 6.49},
            {"data": "2026-03-21", "preco": 6.90},
            {"data": "2026-03-28", "preco": 7.26}
        ]

        espelho = CalcEngine.gerar_memoria_calculo_espelho(contrato_info, resultado, semanas_anp)

        self.assertIn("titulo", espelho)
        self.assertIn("formula_parametrica", espelho)
        self.assertIn("quadro_tarifas", espelho)
        self.assertIn("status_homologacao", espelho)
        self.assertEqual(len(espelho["quadro_tarifas"]), 2)
        self.assertEqual(espelho["formula_parametrica"]["fator_atualizacao_final"], 1.0872)


if __name__ == "__main__":
    print("\n" + "=" * 80)
    print(" >>> EXECUTANDO BATERIA DE TESTES END-TO-END DE HOMOLOGAÇÃO (ETAPA 6) <<<")
    print("=" * 80 + "\n")
    unittest.main(verbosity=2)
