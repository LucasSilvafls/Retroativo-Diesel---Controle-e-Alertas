#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
SISTEMA RETROATIVO AUTOMÁTICO - PROCESSADOR DE UPLOAD MANUAL (FALLBACK)
Módulo reutilizável para ingestão manual segura de planilhas ANP (.xlsx / .csv)
=============================================================================
Permite ao analista ou gestor processar uma planilha oficial (.xlsx) ou
arquivo tabular (.csv) da ANP, garantindo validação de assinatura/limites,
sanidade de preços, idempotência via SupabaseSync e consulta de gatilhos.
"""

import csv
import hashlib
import io
import json
import logging
import os
import sys
import tempfile
from datetime import datetime
from io import BytesIO
from pathlib import Path
from typing import Any, Dict, List, Union

# Ajustar sys.path para importação tanto da raiz quanto da subpasta bot
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))

try:
    from bot.extract_anp import (
        DEFAULT_ESTADO,
        DEFAULT_PRODUTO,
        MAX_DOWNLOAD_BYTES,
        OfficialANPParser,
        SupabaseSync,
        carregar_env,
        is_valid_diesel_price_triple,
    )
except ImportError:
    from extract_anp import (
        DEFAULT_ESTADO,
        DEFAULT_PRODUTO,
        MAX_DOWNLOAD_BYTES,
        OfficialANPParser,
        SupabaseSync,
        carregar_env,
        is_valid_diesel_price_triple,
    )

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

logger = logging.getLogger("anp_upload_handler")


def _read_input_bytes(arquivo_ou_bytes: Union[str, Path, bytes, BytesIO]) -> bytes:
    if isinstance(arquivo_ou_bytes, bytes):
        data = arquivo_ou_bytes
    elif isinstance(arquivo_ou_bytes, BytesIO):
        data = arquivo_ou_bytes.getvalue()
    else:
        path_obj = Path(arquivo_ou_bytes)
        if not path_obj.exists():
            raise FileNotFoundError(f"Arquivo não encontrado: {path_obj}")
        size = path_obj.stat().st_size
        if size > MAX_DOWNLOAD_BYTES:
            raise ValueError(f"Arquivo excede o limite de segurança ({MAX_DOWNLOAD_BYTES} bytes).")
        data = path_obj.read_bytes()

    if len(data) > MAX_DOWNLOAD_BYTES:
        raise ValueError(f"Conteúdo excede o limite de segurança ({MAX_DOWNLOAD_BYTES} bytes).")
    return data


def _normalize_date_str(raw_val: str) -> str:
    s = str(raw_val or "").strip()
    if not s:
        return ""
    if "/" in s:
        parts = s[:10].split("/")
        if len(parts) == 3 and len(parts[2]) == 4:
            return f"{parts[2]}-{parts[1].zfill(2)}-{parts[0].zfill(2)}"
    try:
        return datetime.strptime(s[:10], "%Y-%m-%d").date().isoformat()
    except ValueError:
        return ""


def _parse_csv_microdados(
    raw_bytes: bytes,
    target_estado: str,
    target_produto: str,
    fonte_url: str,
) -> List[Dict[str, Any]]:
    """Analisa CSV oficial da ANP (separado por ';' ou ',') agrupando por semana e município/estado."""
    text = raw_bytes.decode("utf-8-sig", errors="replace")
    sample = text[:4096]
    delimiter = ";" if sample.count(";") >= sample.count(",") else ","
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    if not reader.fieldnames:
        return []

    target_est_upper = target_estado.strip().upper()
    is_ms_target = target_est_upper in ("MS", "MATO GROSSO DO SUL")

    buckets: Dict[str, List[float]] = {}
    dates_map: Dict[str, str] = {}
    muni_map: Dict[str, str] = {}

    for row in reader:
        norm = {(k or "").strip().upper(): (v or "").strip() for k, v in row.items()}
        est = (
            norm.get("ESTADO - SIGLA")
            or norm.get("ESTADO")
            or norm.get("UF")
            or ""
        ).upper()
        prod = (norm.get("PRODUTO") or "").upper()
        muni = (norm.get("MUNICIPIO") or norm.get("MUNICÍPIO") or "").upper()
        data_coleta = _normalize_date_str(
            norm.get("DATA DA COLETA")
            or norm.get("DATA FINAL")
            or norm.get("DATA INICIAL")
            or norm.get("DATA")
            or ""
        )
        raw_valor = (
            norm.get("VALOR DE VENDA")
            or norm.get("PREÇO MÉDIO REVENDA")
            or norm.get("PRECO MEDIO REVENDA")
            or norm.get("PRECO_MEDIO")
            or ""
        ).replace(",", ".")

        est_match = (est in ("MS", "MATO GROSSO DO SUL")) if is_ms_target else (target_est_upper in est)
        prod_match = ("S10" in prod or "S-10" in prod) if "S10" in target_produto.upper() else (target_produto.upper() in prod)
        if not (est_match and prod_match and data_coleta and raw_valor):
            continue

        try:
            preco = float(raw_valor)
        except ValueError:
            continue

        if not is_valid_diesel_price_triple(preco, preco, preco):
            continue

        # Agrupa em nível estadual e, caso seja Três Lagoas, também no escopo municipal
        state_key = f"ESTADO|{data_coleta}"
        buckets.setdefault(state_key, []).append(preco)
        dates_map[state_key] = data_coleta
        muni_map[state_key] = "MATO GROSSO DO SUL (ESTADO)" if is_ms_target else target_est_upper

        if "TRES LAGOAS" in muni.replace("Ê", "E"):
            tl_key = f"TRES_LAGOAS|{data_coleta}"
            buckets.setdefault(tl_key, []).append(preco)
            dates_map[tl_key] = data_coleta
            muni_map[tl_key] = "TRÊS LAGOAS"

    registros: List[Dict[str, Any]] = []
    for key, prices in buckets.items():
        if not prices:
            continue
        dt_iso = dates_map[key]
        municipio_nome = muni_map[key]
        p_med = round(sum(prices) / len(prices), 4)
        p_min = round(min(prices), 4)
        p_max = round(max(prices), 4)
        if not is_valid_diesel_price_triple(p_med, p_min, p_max):
            continue
        postos = len(prices)
        estado_full = "MATO GROSSO DO SUL" if is_ms_target else target_est_upper
        raw_hash = f"{municipio_nome}|OLEO DIESEL S10|{dt_iso}|{dt_iso}|{p_med:.4f}|{postos}"
        h_ext = hashlib.sha256(raw_hash.encode("utf-8")).hexdigest()
        registros.append(
            {
                "data_inicio_semana": dt_iso,
                "data_fim_semana": dt_iso,
                "estado": estado_full,
                "municipio": municipio_nome,
                "produto": "OLEO DIESEL S10",
                "preco_medio_revenda": p_med,
                "preco_minimo": p_min,
                "preco_maximo": p_max,
                "postos_pesquisados": postos,
                "fonte_url": fonte_url,
                "hash_extracao": h_ext,
            }
        )

    return registros


def processar_upload_planilha(
    arquivo_ou_bytes: Union[str, Path, bytes, BytesIO],
    nome_arquivo: str,
    estado: str = DEFAULT_ESTADO,
    produto: str = DEFAULT_PRODUTO,
    dry_run: bool = False,
) -> Dict[str, Any]:
    """
    Processa um arquivo enviado por upload manual (XLSX ou CSV) e sincroniza no Supabase.
    """
    carregar_env()
    safe_name = Path(nome_arquivo or "upload.xlsx").name
    extensao = Path(safe_name).suffix.lower()
    fonte_manual = f"UPLOAD_MANUAL_{safe_name}"

    try:
        raw_bytes = _read_input_bytes(arquivo_ou_bytes)
        registros: List[Dict[str, Any]] = []

        if extensao == ".xlsx":
            if len(raw_bytes) < 4 or raw_bytes[:2] != b"PK":
                return {
                    "sucesso": False,
                    "erro": "Arquivo .xlsx inválido ou corrompido (assinatura ZIP ausente).",
                    "nome_arquivo": safe_name,
                    "total_processados": 0,
                }

            rec_ms = OfficialANPParser.parse_estados_sheet(raw_bytes, fonte_manual, estado, produto)
            if rec_ms:
                registros.append(rec_ms)
            rec_tl = OfficialANPParser.parse_municipios_sheet(raw_bytes, fonte_manual, "TRES LAGOAS", produto)
            if rec_tl:
                registros.append(rec_tl)

            if not registros:
                with tempfile.NamedTemporaryFile(suffix=".xlsx", delete=False) as tmp:
                    tmp.write(raw_bytes)
                    tmp_path = tmp.name
                try:
                    registros = OfficialANPParser.parse_excel_historico(
                        tmp_path, target_estado=estado, target_produto=produto
                    )
                finally:
                    if os.path.exists(tmp_path):
                        os.remove(tmp_path)

        elif extensao in (".csv", ".txt"):
            registros = _parse_csv_microdados(
                raw_bytes,
                target_estado=estado,
                target_produto=produto,
                fonte_url=fonte_manual,
            )
        else:
            return {
                "sucesso": False,
                "erro": f"Formato não suportado: '{extensao}'. Envie um arquivo .xlsx ou .csv.",
                "nome_arquivo": safe_name,
                "total_processados": 0,
            }

    except Exception as e:
        logger.error(f"Erro no processamento do arquivo {safe_name}: {e}")
        return {
            "sucesso": False,
            "erro": str(e),
            "nome_arquivo": safe_name,
            "total_processados": 0,
        }

    if not registros:
        return {
            "sucesso": False,
            "erro": f"Nenhum registro válido para '{estado}' e '{produto}' foi encontrado no arquivo.",
            "nome_arquivo": safe_name,
            "total_processados": 0,
        }

    registros.sort(key=lambda x: x["data_fim_semana"], reverse=True)
    mais_recente = registros[0]

    total_salvo = len(registros)
    erros: List[str] = []
    gatilhos: List[Dict[str, Any]] = []

    if not dry_run:
        sync_client = SupabaseSync()
        total_salvo, err_msg = sync_client.upsert_registros(registros)
        if err_msg:
            erros.append(err_msg)
        gatilhos = sync_client.consultar_painel_gatilhos()

    return {
        "sucesso": len(erros) == 0,
        "nome_arquivo": safe_name,
        "total_processados": len(registros),
        "total_salvos": total_salvo,
        "erros": erros,
        "semana_mais_recente": {
            "data_inicio": mais_recente["data_inicio_semana"],
            "data_fim": mais_recente["data_fim_semana"],
            "preco_medio": mais_recente["preco_medio_revenda"],
            "postos": mais_recente["postos_pesquisados"],
        },
        "gatilhos_atualizados": gatilhos,
    }


if __name__ == "__main__":
    if len(sys.argv) > 1:
        caminho_teste = sys.argv[1]
        resultado = processar_upload_planilha(caminho_teste, Path(caminho_teste).name, dry_run="--dry-run" in sys.argv)
        print(json.dumps(resultado, indent=2, ensure_ascii=False))
    else:
        print("Uso: python bot/upload_handler.py <caminho_do_arquivo.xlsx> [--dry-run]")
