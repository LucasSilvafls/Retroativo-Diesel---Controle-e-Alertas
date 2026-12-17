#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
SUÍTE DE TESTES E VALIDAÇÃO DE SEGURANÇA DO ROBÔ EXTRATOR OFICIAL ANP (V2.1)
Testa SSL/TLS estrito, anti-SSRF, cabeçalho dinâmico, sanidade de preços e parsers.
=============================================================================
"""

import io
import ssl
import sys
import unittest
from datetime import datetime
from pathlib import Path
import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from bot.extract_anp import (
    ANPWebScraper,
    OfficialANPParser,
    SupabaseSync,
    OFICIAL_ANP_PAGE_URL,
    create_secure_ssl_context,
    is_trusted_anp_url,
    is_valid_diesel_price_triple,
)
from bot.upload_handler import processar_upload_planilha


class TestOfficialANPExtractor(unittest.TestCase):
    """Testa a extração segura da planilha oficial da ANP e proteções P0-3."""

    def test_01_ssl_context_enforces_certificate_verification(self):
        ctx = create_secure_ssl_context()
        self.assertTrue(ctx.check_hostname, "check_hostname deve estar ativo")
        self.assertEqual(ctx.verify_mode, ssl.CERT_REQUIRED, "verify_mode deve ser CERT_REQUIRED")

        scraper = ANPWebScraper(page_url=OFICIAL_ANP_PAGE_URL, target_ano="2026")
        self.assertTrue(scraper.ssl_ctx.check_hostname)
        self.assertEqual(scraper.ssl_ctx.verify_mode, ssl.CERT_REQUIRED)

        db = SupabaseSync(url="https://exemplo.supabase.co", key="chave-teste")
        self.assertTrue(db.ssl_ctx.check_hostname)
        self.assertEqual(db.ssl_ctx.verify_mode, ssl.CERT_REQUIRED)

    def test_02_anti_ssrf_allowlist_blocks_untrusted_urls(self):
        self.assertTrue(
            is_trusted_anp_url(
                "https://www.gov.br/anp/pt-br/assuntos/precos/2026/resumo_semanal_lpc_2026.xlsx",
                require_xlsx=True,
            )
        )
        # Bloqueia HTTP sem TLS
        self.assertFalse(
            is_trusted_anp_url(
                "http://www.gov.br/anp/pt-br/2026/resumo_semanal_lpc_2026.xlsx",
                require_xlsx=True,
            )
        )
        # Bloqueia metadados cloud e hosts externos
        self.assertFalse(is_trusted_anp_url("http://169.254.169.254/latest/meta-data/"))
        self.assertFalse(
            is_trusted_anp_url(
                "https://evil.attacker.com/anp/2026/resumo_semanal_lpc_2026.xlsx",
                require_xlsx=True,
            )
        )
        # Bloqueia path traversal e portas não-padrão
        self.assertFalse(
            is_trusted_anp_url(
                "https://www.gov.br/anp/../../secret.xlsx",
                require_xlsx=True,
            )
        )
        self.assertFalse(
            is_trusted_anp_url(
                "https://www.gov.br:8443/anp/2026/resumo_semanal_lpc_2026.xlsx",
                require_xlsx=True,
            )
        )
        with self.assertRaises(ValueError):
            ANPWebScraper(page_url="https://attacker.example/anp/page", target_ano="2026")

    def test_03_parse_estados_sheet_with_shifted_header_row(self):
        # Simula mudança de layout na ANP onde o cabeçalho desceu da linha 10 para a linha 14
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "ESTADOS"

        for _ in range(13):
            ws.append([])

        headers = [
            "DATA INICIAL", "DATA FINAL", "REGIAO", "ESTADOS", "PRODUTO",
            "NÚMERO DE POSTOS PESQUISADOS", "UNIDADE DE MEDIDA", "PREÇO MÉDIO REVENDA",
            "DESVIO PADRÃO REVENDA", "PREÇO MÍNIMO REVENDA", "PREÇO MÁXIMO REVENDA"
        ]
        ws.append(headers)  # Linha 14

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
            8.09,
        ])

        out = io.BytesIO()
        wb.save(out)

        record = OfficialANPParser.parse_estados_sheet(
            out.getvalue(),
            source_url="https://www.gov.br/anp/2026/resumo_semanal_lpc.xlsx",
            target_estado="MATO GROSSO DO SUL",
            target_produto="OLEO DIESEL S10",
        )

        self.assertIsNotNone(record, "Deve detectar dinamicamente o cabeçalho na linha 14")
        self.assertEqual(record["data_inicio_semana"], "2026-03-22")
        self.assertEqual(record["preco_medio_revenda"], 7.26)
        self.assertEqual(record["preco_minimo"], 6.21)
        self.assertEqual(record["preco_maximo"], 8.09)
        self.assertEqual(len(record["hash_extracao"]), 64)

    def test_04_rejects_corrupted_or_out_of_bounds_prices_and_non_zip_bytes(self):
        self.assertTrue(is_valid_diesel_price_triple(7.26, 6.21, 8.09))
        self.assertFalse(is_valid_diesel_price_triple(-5.0, 6.0, 7.0))
        self.assertFalse(is_valid_diesel_price_triple(0.0, 0.0, 0.0))
        self.assertFalse(is_valid_diesel_price_triple(99.9, 6.0, 105.0))
        self.assertFalse(is_valid_diesel_price_triple(7.26, 8.50, 8.09))  # min > med

        # Rejeita bytes que não são ZIP/XLSX
        self.assertIsNone(
            OfficialANPParser.parse_estados_sheet(b"<html>erro</html>", "https://www.gov.br/anp/a.xlsx")
        )

    def test_05_upload_handler_xlsx_and_csv_dry_run(self):
        # 1. XLSX oficial com ESTADOS + MUNICIPIOS
        wb = openpyxl.Workbook()
        ws_est = wb.active
        ws_est.title = "ESTADOS"
        ws_est.append([
            "DATA INICIAL", "DATA FINAL", "REGIAO", "ESTADOS", "PRODUTO",
            "POSTOS", "UNID", "PREÇO MÉDIO", "DESVIO", "PREÇO MÍNIMO", "PREÇO MÁXIMO"
        ])
        ws_est.append([
            "2026-08-02", "2026-08-08", "CENTRO OESTE", "MATO GROSSO DO SUL",
            "OLEO DIESEL S10", 33, "R$/l", 7.28, 0.25, 6.99, 7.58
        ])
        ws_mun = wb.create_sheet("MUNICIPIOS")
        ws_mun.append([
            "DATA INICIAL", "DATA FINAL", "REGIAO", "ESTADO", "MUNICÍPIO", "PRODUTO",
            "POSTOS", "UNID", "PREÇO MÉDIO", "DESVIO", "PREÇO MÍNIMO", "PREÇO MÁXIMO"
        ])
        ws_mun.append([
            "2026-08-02", "2026-08-08", "CENTRO OESTE", "MATO GROSSO DO SUL", "TRES LAGOAS",
            "OLEO DIESEL S10", 8, "R$/l", 7.31, 0.18, 7.05, 7.55
        ])
        buf = io.BytesIO()
        wb.save(buf)

        res_xlsx = processar_upload_planilha(buf.getvalue(), "boletim_2026.xlsx", dry_run=True)
        self.assertTrue(res_xlsx["sucesso"])
        self.assertEqual(res_xlsx["total_processados"], 2)

        # 2. CSV microdados oficial
        csv_content = (
            "Estado - Sigla;Municipio;Produto;Data da Coleta;Valor de Venda\n"
            "MS;TRES LAGOAS;OLEO DIESEL S10;15/08/2026;7,34\n"
            "MS;CAMPO GRANDE;OLEO DIESEL S10;15/08/2026;7,22\n"
        ).encode("utf-8")
        res_csv = processar_upload_planilha(csv_content, "microdados_ms.csv", dry_run=True)
        self.assertTrue(res_csv["sucesso"])
        self.assertEqual(res_csv["total_processados"], 2)

        # 3. Rejeita .xlsx falso sem assinatura ZIP
        res_bad = processar_upload_planilha(b"NOT_A_ZIP", "falso.xlsx", dry_run=True)
        self.assertFalse(res_bad["sucesso"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
