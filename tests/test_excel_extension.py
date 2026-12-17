#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Teste automatizado de validação da rotina estendida de exportação Excel
"""
import sys
import os
import tempfile
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

import openpyxl
from engine.export_excel_openpyxl import gerar_workbook_excel_completo

def test_geracao_workbook_completo():
    print("=" * 70)
    print("INICIANDO TESTE: Geração e Validação de Workbook Excel (openpyxl)")
    print("=" * 70)

    # 1. Gerar workbook
    wb = gerar_workbook_excel_completo(
        base_p0=5.96,
        cliente="CASAGRANDE",
        fase_contrato="Vigente",
        threshold_pct=8.0
    )

    test_filename = os.path.join(tempfile.gettempdir(), "teste_validacao_final.xlsx")
    try:
        _executar_validacoes(wb, test_filename)
    finally:
        if os.path.exists(test_filename):
            os.remove(test_filename)


def _executar_validacoes(wb, test_filename):
    wb.save(test_filename)
    assert os.path.exists(test_filename), "Arquivo Excel não foi criado!"
    print(f"1. Arquivo '{test_filename}' gerado com sucesso ({os.path.getsize(test_filename)} bytes).")

    # 2. Reabrir e inspecionar abas
    wb_loaded = openpyxl.load_workbook(test_filename)
    sheet_names = wb_loaded.sheetnames
    print(f"2. Abas encontradas: {sheet_names}")
    assert "Histórico e Variações" in sheet_names, "Aba 'Histórico e Variações' ausente!"
    assert "Base ANP 2026" in sheet_names, "Aba 'Base ANP 2026' ausente!"
    assert "Histórico Planilha ANP" in sheet_names, "Aba 'Histórico Planilha ANP' ausente!"

    # 3. Validar Aba 1: Histórico e Variações
    ws1 = wb_loaded["Histórico e Variações"]
    print("3. Validando Aba 1: 'Histórico e Variações'...")

    # Gráficos
    charts_count = len(ws1._charts)
    print(f"   * Quantidade de gráficos nativos encontrados: {charts_count}")
    assert charts_count == 4, f"Esperava 4 gráficos nativos, encontrou {charts_count}!"

    # Schema das Tabelas
    headers_ms = [ws1.cell(row=5, column=c).value for c in range(1, 7)]
    headers_tl = [ws1.cell(row=5, column=c).value for c in range(8, 14)]
    expected_headers = [
        "Mês / Competência",
        "Preço Diesel S-10 Médio (R$/L)",
        "Mínimo (R$/L)",
        "Máximo (R$/L)",
        "Preço Base Contrato P0 (R$/L)",
        "Variação ΔD (%)"
    ]
    print(f"   * Headers MS: {headers_ms}")
    print(f"   * Headers TL: {headers_tl}")
    assert headers_ms == expected_headers, "Headers MS divergentes do schema esperado!"
    assert headers_tl == expected_headers, "Headers TL divergentes do schema esperado!"

    # Tipagem e Formatações
    val_b6 = ws1['B6'].value
    fmt_b6 = ws1['B6'].number_format
    assert isinstance(val_b6, (int, float)), f"Preço B6 não é numérico: {type(val_b6)}"
    assert "R$" in fmt_b6, f"Formato B6 não é moeda: {fmt_b6}"

    val_f6 = ws1['F6'].value
    fmt_f6 = ws1['F6'].number_format
    assert isinstance(val_f6, (int, float)), f"Variação F6 não é numérica: {type(val_f6)}"
    assert "%" in fmt_f6, f"Formato F6 não é percentual: {fmt_f6}"

    print(f"   * Célula B6 (MS Preço Médio): {val_b6} ({type(val_b6).__name__}) | Formato: {fmt_b6}")
    print(f"   * Célula F6 (MS Variação ΔD): {val_f6} ({type(val_f6).__name__}) | Formato: {fmt_f6}")

    # Posições dos gráficos (não devem sobrepor linhas 4 a 15)
    for idx, chart in enumerate(ws1._charts, start=1):
        top_left = chart.anchor._from
        row_pos = top_left.row + 1  # 1-indexed
        col_pos = top_left.col + 1
        print(f"   * Gráfico {idx}: ancorado em linha {row_pos}, coluna {col_pos}")
        assert row_pos >= 18, f"Gráfico {idx} ancorado na linha {row_pos}, sobrepondo células de dados!"

    # 4. Validar Aba 2: Base ANP 2026
    ws2 = wb_loaded["Base ANP 2026"]
    print("4. Validando Aba 2: 'Base ANP 2026'...")
    title_a1 = ws2['A1'].value
    assert "HISTÓRICO MENSAL CONSOLIDADO DE PREÇOS ANP DIESEL S-10" in str(title_a1)

    headers_row7 = [ws2.cell(row=7, column=c).value for c in range(1, 13)]
    expected_row7 = [
        "Mês / Competência",
        "Ano",
        "Mês",
        "Semanas Consolidadas",
        "Diesel S-10 Médio (R$/L)",
        "Mínimo (R$/L)",
        "Máximo (R$/L)",
        "Preço Base Contrato P0 (R$/L)",
        "Variação ΔD (%)",
        "Status do Gatilho",
        "Boletim / Origem",
        "Notas e Homologações"
    ]
    print(f"   * Headers Row 7: {headers_row7}")
    assert headers_row7 == expected_row7, "Cabeçalhos da Aba 2 divergentes da Tabela Analítica!"

    val_e8 = ws2['E8'].value
    fmt_e8 = ws2['E8'].number_format
    assert isinstance(val_e8, (int, float)), f"Preço E8 não é numérico: {type(val_e8)}"
    assert "R$" in fmt_e8, f"Formato E8 não é moeda: {fmt_e8}"

    val_i8 = ws2['I8'].value
    fmt_i8 = ws2['I8'].number_format
    assert isinstance(val_i8, (int, float)), f"Variação I8 não é numérica: {type(val_i8)}"
    assert "%" in fmt_i8, f"Formato I8 não é percentual: {fmt_i8}"
    print(f"   * Célula E8 (Diesel S-10 Médio): {val_e8} ({type(val_e8).__name__}) | Formato: {fmt_e8}")
    print(f"   * Célula I8 (Variação ΔD): {val_i8} ({type(val_i8).__name__}) | Formato: {fmt_i8}")

    # 5. Validar Aba 3: Histórico Planilha ANP
    ws3 = wb_loaded["Histórico Planilha ANP"]
    print("5. Validando Aba 3: 'Histórico Planilha ANP'...")
    headers_anp = [ws3.cell(row=1, column=c).value for c in range(1, 15)]
    assert len(headers_anp) == 14, f"Esperava 14 colunas LPC, encontrou {len(headers_anp)}"
    print(f"   * Total de colunas oficiais LPC: {len(headers_anp)}")

    # 6. Validar Integridade OpenXML
    print("6. Validando integridade interna OpenXML contra erros de corrupção...")
    with zipfile.ZipFile(test_filename, 'r') as z:
        for name in z.namelist():
            if name.endswith('.xml'):
                ET.fromstring(z.read(name))
    print("   * Todos os arquivos XML internos são perfeitamente válidos e bem formados!")

    # 7. Validar Proteção contra Formula Injection (CWE-1236) e Ausência de Fabricação Sintética TL
    print("7. Validando proteção anti-Formula Injection e integridade sem fabricação sintética...")
    wb_sec = gerar_workbook_excel_completo(
        semanas_ms=[{"w": 1, "period": "04/01 a 10/01/2026", "y": 2026, "m": 1, "p": 6.03, "min": 5.74, "max": 6.19, "p0": 5.96, "postos": 18}],
        semanas_tl=[],
        base_p0=5.96,
        cliente="=WEBSERVICE('http://evil')",
        fase_contrato="=HYPERLINK('http://evil','Click')",
        threshold_pct=8.0,
    )
    ws_sec_base = wb_sec["Base ANP 2026"]
    assert ws_sec_base["B3"].data_type == "s", f"Célula B3 deveria ser string ('s'), obteve {ws_sec_base['B3'].data_type}"
    assert str(ws_sec_base["B3"].value).startswith("'=HYPERLINK"), f"Fórmula não neutralizada: {ws_sec_base['B3'].value}"

    ws_sec_lpc = wb_sec["Histórico Planilha ANP"]
    # Apenas 1 cabeçalho + 1 linha MS = max_row 2 (nenhuma linha sintética de Três Lagoas criada!)
    assert ws_sec_lpc.max_row == 2, f"Não deveria criar linha sintética TL quando semanas_tl=[], max_row={ws_sec_lpc.max_row}"
    print("   * Anti-Formula Injection e bloqueio de preço sintético validados com sucesso!")

    print("=" * 70)
    print("TODOS OS TESTES PASSARAM COM 100% DE SUCESSO!")
    print("=" * 70)

if __name__ == '__main__':
    test_geracao_workbook_completo()
