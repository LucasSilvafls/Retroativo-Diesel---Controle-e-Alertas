#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
SUÍTE DE TESTES E VALIDAÇÃO DO ROBÔ EXTRATOR ANP (ETAPA 3)
Testa os parsers, cálculos temporais, geração de hash, ingestão e gatilhos.
=============================================================================
"""

import os
import sys
import unittest
from datetime import datetime, date
from io import StringIO
from pathlib import Path

# Ajustar PYTHONPATH para permitir importação de bot
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from bot.extract_anp import (
    normalizar_texto,
    normalizar_estado,
    normalizar_produto,
    obter_limites_semana_anp,
    gerar_hash_extracao,
    converter_para_float,
    ANPDataParser,
    SupabaseClient
)
from bot.upload_handler import processar_upload_planilha


class TestANPExtractorUnit(unittest.TestCase):
    """Testes unitários de regras de negócio, temporais e parsers."""

    def test_normalizacao_texto(self):
        self.assertEqual(normalizar_texto("  óleo diesel s-10 "), "OLEO DIESEL S-10")
        self.assertEqual(normalizar_texto("Mato Grosso do Sul"), "MATO GROSSO DO SUL")

    def test_normalizacao_estado(self):
        self.assertEqual(normalizar_estado("MS"), "MATO GROSSO DO SUL")
        self.assertEqual(normalizar_estado(" Mato Grosso do Sul "), "MATO GROSSO DO SUL")
        self.assertEqual(normalizar_estado("SP"), "SAO PAULO")

    def test_normalizacao_produto(self):
        self.assertEqual(normalizar_produto("ÓLEO DIESEL S10"), "OLEO DIESEL S10")
        self.assertEqual(normalizar_produto("DIESEL S-10"), "OLEO DIESEL S10")
        self.assertEqual(normalizar_produto("OLEO DIESEL"), "OLEO DIESEL")

    def test_obter_limites_semana_anp(self):
        # Testar uma quarta-feira: 25/03/2026
        # Domingo anterior: 22/03/2026, Sábado seguinte: 28/03/2026
        dt = datetime(2026, 3, 25)
        inicio, fim = obter_limites_semana_anp(dt)
        self.assertEqual(inicio, date(2026, 3, 22))
        self.assertEqual(fim, date(2026, 3, 28))
        self.assertEqual((fim - inicio).days, 6)

        # Testar um domingo: 22/03/2026 (deve manter o mesmo domingo)
        dt_domingo = datetime(2026, 3, 22)
        ini_dom, fim_dom = obter_limites_semana_anp(dt_domingo)
        self.assertEqual(ini_dom, date(2026, 3, 22))
        self.assertEqual(fim_dom, date(2026, 3, 28))

        # Testar um sábado: 28/03/2026 (deve manter a mesma semana)
        dt_sabado = datetime(2026, 3, 28)
        ini_sab, fim_sab = obter_limites_semana_anp(dt_sabado)
        self.assertEqual(ini_sab, date(2026, 3, 22))
        self.assertEqual(fim_sab, date(2026, 3, 28))

    def test_gerar_hash_extracao(self):
        h1 = gerar_hash_extracao("MATO GROSSO DO SUL", "OLEO DIESEL S10", date(2026, 3, 22), date(2026, 3, 28), 7.2600, 115)
        h2 = gerar_hash_extracao("MATO GROSSO DO SUL", "OLEO DIESEL S10", date(2026, 3, 22), date(2026, 3, 28), 7.2600, 115)
        h3 = gerar_hash_extracao("MATO GROSSO DO SUL", "OLEO DIESEL S10", date(2026, 3, 22), date(2026, 3, 28), 7.2700, 115)

        self.assertEqual(h1, h2, "O hash deve ser idêntico e determinístico para os mesmos parâmetros.")
        self.assertNotEqual(h1, h3, "Variações no preço médio devem alterar o hash.")

    def test_converter_para_float(self):
        self.assertEqual(converter_para_float("6,44"), 6.44)
        self.assertEqual(converter_para_float(6.44), 6.44)
        self.assertEqual(converter_para_float("6.44"), 6.44)
        self.assertIsNone(converter_para_float("-"))
        self.assertIsNone(converter_para_float(None))

    def test_parse_microdados_csv_simulado(self):
        csv_mock = """Regiao - Sigla;Estado - Sigla;Municipio;Revenda;CNPJ da Revenda;Nome da Rua;Numero Rua;Complemento;Bairro;Cep;Produto;Data da Coleta;Valor de Venda;Valor de Compra;Unidade de Medida;Bandeira
CO;MS;CAMPO GRANDE;POSTO TESTE A;00.000.000/0001-00;RUA A;100;;CENTRO;79000-000;OLEO DIESEL S10;25/03/2026;7,20;;R$ / litro;BRANCA
CO;MS;CAMPO GRANDE;POSTO TESTE B;00.000.000/0002-00;RUA B;200;;CENTRO;79000-000;OLEO DIESEL S10;26/03/2026;7,40;;R$ / litro;IPIRANGA
CO;MS;DOURADOS;POSTO TESTE C;00.000.000/0003-00;RUA C;300;;CENTRO;79800-000;OLEO DIESEL S10;27/03/2026;7,30;;R$ / litro;VIBRA
CO;SP;SAO PAULO;POSTO SP;00.000.000/0004-00;RUA SP;400;;CENTRO;01000-000;OLEO DIESEL S10;25/03/2026;6,50;;R$ / litro;SHELL
CO;MS;CAMPO GRANDE;POSTO GAS;00.000.000/0005-00;RUA G;500;;CENTRO;79000-000;GASOLINA COMUM;25/03/2026;5,80;;R$ / litro;BRANCA
"""
        registros = ANPDataParser.parse_microdados_csv(
            StringIO(csv_mock),
            target_estado="MATO GROSSO DO SUL",
            target_produto="OLEO DIESEL S10"
        )

        self.assertEqual(len(registros), 1, "Deve agrupar os 3 postos de MS em uma única semana.")
        semana = registros[0]
        self.assertEqual(semana["data_inicio_semana"], "2026-03-22")
        self.assertEqual(semana["data_fim_semana"], "2026-03-28")
        self.assertEqual(semana["estado"], "MATO GROSSO DO SUL")
        self.assertEqual(semana["produto"], "OLEO DIESEL S10")
        self.assertEqual(semana["preco_minimo"], 7.20)
        self.assertEqual(semana["preco_maximo"], 7.40)
        self.assertEqual(semana["preco_medio_revenda"], 7.30)
        self.assertEqual(semana["postos_pesquisados"], 3)

    def test_parse_excel_historico_real(self):
        caminho_xlsx = Path("2026 05 06 Histórico Diesel ANP MS.xlsx")
        if not caminho_xlsx.exists():
            self.skipTest("Arquivo Excel histórico não encontrado no workspace.")

        registros = ANPDataParser.parse_excel_historico(
            str(caminho_xlsx),
            target_estado="MATO GROSSO DO SUL",
            target_produto="OLEO DIESEL S10"
        )

        self.assertGreater(len(registros), 100, "Deve ler mais de 100 séries históricas de MS S10.")
        
        # Encontrar registro de 2026-04-01
        abr_2026 = next((r for r in registros if "2026-04" in r["data_inicio_semana"]), None)
        self.assertIsNotNone(abr_2026, "Deve conter o registro de abril/2026.")
        self.assertAlmostEqual(abr_2026["preco_medio_revenda"], 7.35, places=2)
        self.assertEqual(abr_2026["postos_pesquisados"], 119)


class TestUploadHandler(unittest.TestCase):
    """Testa a função de upload manual e fallback."""

    def test_upload_excel_fallback_dry_run(self):
        caminho_xlsx = Path("2026 05 06 Histórico Diesel ANP MS.xlsx")
        if not caminho_xlsx.exists():
            self.skipTest("Arquivo Excel não disponível.")

        res = processar_upload_planilha(
            str(caminho_xlsx),
            caminho_xlsx.name,
            estado="MATO GROSSO DO SUL",
            produto="OLEO DIESEL S10",
            dry_run=True
        )

        self.assertTrue(res["sucesso"])
        self.assertGreater(res["total_processados"], 100)
        self.assertIn("semana_mais_recente", res)
        self.assertEqual(res["semana_mais_recente"]["postos"], 119)


def executar_testes():
    print("\n" + "=" * 65)
    print(" >>> EXECUTANDO SUÍTE DE TESTES UNITÁRIOS DO ROBÔ ANP <<<")
    print("=" * 65 + "\n")
    loader = unittest.TestLoader()
    suite = unittest.TestSuite()
    suite.addTest(loader.loadTestsFromTestCase(TestANPExtractorUnit))
    suite.addTest(loader.loadTestsFromTestCase(TestUploadHandler))
    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)
    return result.wasSuccessful()


if __name__ == "__main__":
    sucesso = executar_testes()
    sys.exit(0 if sucesso else 1)
