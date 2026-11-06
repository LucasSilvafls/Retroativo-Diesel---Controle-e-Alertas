#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
SISTEMA RETROATIVO AUTOMÁTICO - PROCESSADOR DE UPLOAD MANUAL (FALLBACK)
Módulo reutilizável para APIs (Next.js, FastAPI, Flask) e scripts de carga
=============================================================================
Permite ao analista ou gestor fazer o upload de uma planilha oficial (.xlsx)
ou microdados (.csv) baixados da ANP, garantindo a ingestão com validação,
idempotência e recálculo imediato do painel de gatilhos.
"""

import os
import sys
import json
import logging
from io import BytesIO
from pathlib import Path
from typing import Dict, Any, Union, Optional

# Ajustar sys.path para importação tanto da raiz quanto da subpasta bot
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))

try:
    from bot.extract_anp import (
        ANPDataParser,
        SupabaseClient,
        carregar_env,
        DEFAULT_ESTADO,
        DEFAULT_PRODUTO
    )
except ImportError:
    from extract_anp import (
        ANPDataParser,
        SupabaseClient,
        carregar_env,
        DEFAULT_ESTADO,
        DEFAULT_PRODUTO
    )

# Garantir UTF-8 no stdout
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

logger = logging.getLogger("anp_upload_handler")


def processar_upload_planilha(
    arquivo_ou_bytes: Union[str, Path, bytes, BytesIO],
    nome_arquivo: str,
    estado: str = DEFAULT_ESTADO,
    produto: str = DEFAULT_PRODUTO,
    dry_run: bool = False
) -> Dict[str, Any]:
    """
    Processa um arquivo enviado por upload manual (XLSX ou CSV) e grava no Supabase.

    Retorna um dicionário detalhado com o status da operação, total de linhas
    ingeridas e o estado resultante do painel de gatilhos.
    """
    carregar_env()
    client = SupabaseClient()
    
    extensao = Path(nome_arquivo).suffix.lower()
    registros = []

    try:
        if extensao == ".xlsx":
            # Se forem bytes, salva em arquivo temporário ou usa BytesIO
            if isinstance(arquivo_ou_bytes, bytes):
                import tempfile
                with tempfile.NamedTemporaryFile(suffix=".xlsx", delete=False) as tmp:
                    tmp.write(arquivo_ou_bytes)
                    tmp_path = tmp.name
                try:
                    registros = ANPDataParser.parse_excel_historico(tmp_path, target_estado=estado, target_produto=produto)
                finally:
                    if os.path.exists(tmp_path):
                        os.remove(tmp_path)
            elif isinstance(arquivo_ou_bytes, BytesIO):
                import tempfile
                with tempfile.NamedTemporaryFile(suffix=".xlsx", delete=False) as tmp:
                    tmp.write(arquivo_ou_bytes.getvalue())
                    tmp_path = tmp.name
                try:
                    registros = ANPDataParser.parse_excel_historico(tmp_path, target_estado=estado, target_produto=produto)
                finally:
                    if os.path.exists(tmp_path):
                        os.remove(tmp_path)
            else:
                registros = ANPDataParser.parse_excel_historico(str(arquivo_ou_bytes), target_estado=estado, target_produto=produto)

        elif extensao in (".csv", ".txt"):
            if isinstance(arquivo_ou_bytes, bytes):
                arquivo_ou_bytes = BytesIO(arquivo_ou_bytes)
            registros = ANPDataParser.parse_microdados_csv(
                arquivo_ou_bytes,
                target_estado=estado,
                target_produto=produto,
                fonte_url=f"UPLOAD_MANUAL_{nome_arquivo}"
            )
        else:
            return {
                "sucesso": False,
                "erro": f"Formato não suportado: '{extensao}'. Envie um arquivo .xlsx ou .csv.",
                "total_processados": 0
            }

    except Exception as e:
        logger.error(f"Erro no processamento do arquivo {nome_arquivo}: {e}")
        return {
            "sucesso": False,
            "erro": str(e),
            "nome_arquivo": nome_arquivo,
            "total_processados": 0
        }

    if not registros:
        return {
            "sucesso": False,
            "erro": f"Nenhum registro correspondente a '{estado}' e '{produto}' foi encontrado no arquivo.",
            "nome_arquivo": nome_arquivo,
            "total_processados": 0
        }

    # Ordenar registros pela data mais recente
    registros.sort(key=lambda x: x["data_fim_semana"], reverse=True)
    mais_recente = registros[0]

    total_salvo = len(registros)
    erros = []

    if not dry_run:
        total_salvo, erros = client.upsert_historico_anp(registros)

    # Obter situação dos gatilhos após a carga
    gatilhos = client.consultar_painel_gatilhos() if not dry_run else []

    return {
        "sucesso": len(erros) == 0,
        "nome_arquivo": nome_arquivo,
        "total_processados": len(registros),
        "total_salvos": total_salvo,
        "erros": erros,
        "semana_mais_recente": {
            "data_inicio": mais_recente["data_inicio_semana"],
            "data_fim": mais_recente["data_fim_semana"],
            "preco_medio": mais_recente["preco_medio_revenda"],
            "postos": mais_recente["postos_pesquisados"]
        },
        "gatilhos_atualizados": gatilhos
    }


if __name__ == "__main__":
    # Teste de execução direta via linha de comando
    if len(sys.argv) > 1:
        caminho_teste = sys.argv[1]
        print(f"Processando arquivo de teste: {caminho_teste}")
        resultado = processar_upload_planilha(caminho_teste, Path(caminho_teste).name)
        print(json.dumps(resultado, indent=2, ensure_ascii=False))
    else:
        print("Uso: python bot/upload_handler.py <caminho_do_arquivo.xlsx>")
