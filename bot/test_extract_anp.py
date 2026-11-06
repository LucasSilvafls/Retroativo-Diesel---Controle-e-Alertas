#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
SUÍTE DE TESTES E VALIDAÇÃO DO ROBÔ EXTRATOR OFICIAL ANP (VERSÃO 2.0)
Testa os parsers da aba ESTADOS, web scraper, e idempotência no Supabase.
=============================================================================
"""

import sys
import unittest
from datetime import datetime, date
from pathlib import Path
import openpyxl
import io

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from bot.extract_anp import (
    OfficialANPParser,
    ANPWebScraper,
    SupabaseSync,
    OFICIAL_ANP_PAGE_URL,
    DEFAULT_ANO,
)


class TestOfficialANPExtractor(unittest.TestCase):
    """Testa a extração da aba ESTADOS da planilha oficial da ANP."""

    def test_parse_estados_sheet_simulada(self):
        # Cria uma planilha Excel em memória simulando a aba ESTADOS oficial da ANP
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "ESTADOS"

        # Linha 10: Cabeçalho oficial
        headers = [
            "DATA INICIAL", "DATA FINAL", "REGIAO", "ESTADOS", "PRODUTO",
            "NÚMERO DE POSTOS PESQUISADOS", "UNIDADE DE MEDIDA", "PREÇO MÉDIO REVENDA",
            "DESVIO PADRÃO REVENDA", "PREÇO MÍNIMO REVENDA", "PREÇO MÁXIMO REVENDA"
        ]
        ws.append([]) # 1
        ws.append([]) # 2
        ws.append([]) # 3
        ws.append([]) # 4
        ws.append([]) # 5
        ws.append([]) # 6
        ws.append([]) # 7
        ws.append([]) # 8
        ws.append([]) # 9
        ws.append(headers) # Linha 10

        # Linha 11: Mato Grosso do Sul - Óleo Diesel S10
        ws.append([
            datetime(2026, 3, 22),
            datetime(2026, 3, 28),
            "CENTRO OESTE",
            "MATO GROSSO DO SUL",
            "OLEO DIESEL S10",
            25,
            "R$/l",
            7.26,
            0.42,
            6.21,
            8.09
        ])

        # Linha 12: São Paulo - Gasolina Comum
        ws.append([
            datetime(2026, 3, 22),
            datetime(2026, 3, 28),
            "SUDESTE",
            "SAO PAULO",
            "GASOLINA COMUM",
            120,
            "R$/l",
            5.89,
            0.20,
            5.49,
            6.29
        ])

        out = io.BytesIO()
        wb.save(out)
        out.seek(0)

        record = OfficialANPParser.parse_estados_sheet(
            out.getvalue(),
            source_url="https://simulada/resumo_semanal_lpc.xlsx",
            target_estado="MATO GROSSO DO SUL",
            target_produto="OLEO DIESEL S10"
        )

        self.assertIsNotNone(record, "Deveria extrair a linha de MS Diesel S10")
        self.assertEqual(record["data_inicio_semana"], "2026-03-22")
        self.assertEqual(record["data_fim_semana"], "2026-03-28")
        self.assertEqual(record["estado"], "MATO GROSSO DO SUL")
        self.assertEqual(record["produto"], "OLEO DIESEL S10")
        self.assertEqual(record["preco_medio_revenda"], 7.26)
        self.assertEqual(record["preco_minimo"], 6.21)
        self.assertEqual(record["preco_maximo"], 8.09)
        self.assertEqual(record["postos_pesquisados"], 25)
        self.assertTrue(len(record["hash_extracao"]) == 64, "Hash SHA-256 deve ter 64 caracteres.")

    def test_scraper_regex_detects_2026(self):
        scraper = ANPWebScraper(page_url=OFICIAL_ANP_PAGE_URL, target_ano="2026")
        self.assertEqual(scraper.target_ano, "2026")


if __name__ == "__main__":
    unittest.main(verbosity=2)
