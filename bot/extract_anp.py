#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
SISTEMA RETROATIVO AUTOMÁTICO - ROBÔ EXTRATOR ANP OFICIAL (VERSÃO 2.0)
Cliente Piloto: Eldorado Brasil Celulose | Operador: Casagrande Locações
=============================================================================
Fonte Oficial:
https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/levantamento-de-precos-de-combustiveis-ultimas-semanas-pesquisadas

Funcionalidades:
1. Web Scraping direto da página oficial da ANP para planilhas `resumo_semanal_lpc_*.xlsx`.
2. Filtro estrito do ano corrente (2026): descarta dados legados de 2024 e 2025.
3. Leitura da aba oficial `ESTADOS`, filtrando 'MATO GROSSO DO SUL' e 'OLEO DIESEL S10'.
4. Ingestão idempotente (UPSERT) na tabela `public.historico_anp` via Supabase REST API.
5. Modos de execução:
   - 'latest' (padrão): baixa e processa apenas a última semana publicada de 2026.
   - 'all-2026': varre e sincroniza todas as semanas publicadas de 2026.
   - 'status': apenas consulta a situação dos contratos na view analítica.
   - 'file': processa uma planilha Excel local.
=============================================================================
"""

import os
import sys
import argparse
import hashlib
import json
import logging
import math
import re
import ssl
import io
import time
import urllib.parse
import urllib.request
import urllib.error
from datetime import datetime, date
from pathlib import Path
from typing import Dict, List, Optional, Tuple, Any

try:
    import certifi
except ImportError:
    certifi = None

# Garantir UTF-8 no stdout
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S"
)
logger = logging.getLogger("anp_official_bot")

# Carregamento de variáveis de ambiente do .env
def carregar_env() -> Dict[str, str]:
    pastas = [Path.cwd(), Path(__file__).resolve().parent.parent, Path(__file__).resolve().parent]
    env_vars = {}
    for p in pastas:
        env_file = p / ".env"
        if env_file.exists():
            try:
                with open(env_file, "r", encoding="utf-8") as f:
                    for line in f:
                        line = line.strip()
                        if line and not line.startswith("#") and "=" in line:
                            k, v = line.split("=", 1)
                            k = k.strip()
                            v = v.strip().strip('"').strip("'")
                            if k not in os.environ:
                                os.environ[k] = v
                            env_vars[k] = v
                break
            except Exception as e:
                logger.warning(f"Erro ao ler .env em {p}: {e}")
    return env_vars

carregar_env()

# Dependências
try:
    import openpyxl
except ImportError:
    logger.error("Pacote 'openpyxl' não instalado. Instale com: pip install openpyxl")
    sys.exit(1)

try:
    import requests
except ImportError:
    requests = None

# Configurações Padrão
OFICIAL_ANP_PAGE_URL = "https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/levantamento-de-precos-de-combustiveis-ultimas-semanas-pesquisadas"
DEFAULT_ESTADO = os.getenv("NEXT_PUBLIC_DEFAULT_ESTADO", "MATO GROSSO DO SUL")
DEFAULT_PRODUTO = os.getenv("NEXT_PUBLIC_DEFAULT_PRODUTO", "OLEO DIESEL S10")
DEFAULT_ANO = os.getenv("ANP_TARGET_YEAR", str(datetime.now().year))
ALLOWED_ANP_HOST = "www.gov.br"
MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024  # Limite anti-DoS: 10 MB por planilha
MIN_VALID_DIESEL_PRICE = 2.00
MAX_VALID_DIESEL_PRICE = 25.00

SUPABASE_URL = os.getenv("NEXT_PUBLIC_SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "")

HTTP_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Casagrande-ANP-Bot/2.1"
}


def create_secure_ssl_context() -> ssl.SSLContext:
    """Cria contexto TLS seguro (TLS >= 1.2) com verificação estrita de certificado e hostname."""
    cafile = certifi.where() if certifi is not None else None
    ctx = ssl.create_default_context(cafile=cafile)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ctx.check_hostname = True
    ctx.verify_mode = ssl.CERT_REQUIRED
    return ctx


def is_trusted_anp_url(raw_url: str, require_xlsx: bool = False) -> bool:
    """Valida URL contra SSRF: exige https://www.gov.br/anp/... sem credenciais embutidas ou portas não padrão."""
    if not raw_url or not isinstance(raw_url, str):
        return False
    try:
        parsed = urllib.parse.urlparse(raw_url.strip())
    except Exception:
        return False

    if parsed.scheme.lower() != "https":
        return False
    if (parsed.hostname or "").lower() != ALLOWED_ANP_HOST:
        return False
    if parsed.username or parsed.password:
        return False
    if parsed.port not in (None, 443):
        return False
    norm_path = urllib.parse.unquote(parsed.path or "")
    if ".." in norm_path or not norm_path.startswith("/anp/"):
        return False
    if require_xlsx and not norm_path.lower().endswith(".xlsx"):
        return False
    return True


def is_valid_diesel_price_triple(p_med: Optional[float], p_min: Optional[float], p_max: Optional[float]) -> bool:
    """Valida invariantes matemáticos e limites de sanidade do preço do Diesel S-10."""
    if p_med is None or p_min is None or p_max is None:
        return False
    if not (math.isfinite(p_med) and math.isfinite(p_min) and math.isfinite(p_max)):
        return False
    if not (MIN_VALID_DIESEL_PRICE <= p_med <= MAX_VALID_DIESEL_PRICE):
        return False
    if not (1.50 <= p_min <= p_med + 0.001):
        return False
    if not (p_med - 0.001 <= p_max <= 35.00):
        return False
    return True


class SafeAnpRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Bloqueia redirecionamentos HTTP para fora do domínio oficial https://www.gov.br/anp/."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        resolved = urllib.parse.urljoin(req.full_url, newurl)
        if not is_trusted_anp_url(resolved, require_xlsx=False):
            raise urllib.error.URLError(f"Redirecionamento bloqueado por política anti-SSRF: {resolved}")
        return super().redirect_request(req, fp, code, msg, headers, resolved)


# =============================================================================
# 1. PARSER OFICIAL DA PLANILHA ANP (ABA 'ESTADOS')
# =============================================================================
class OfficialANPParser:
    @staticmethod
    def _detect_header_row(ws, required_keywords: Tuple[str, ...], max_scan_rows: int = 30) -> Optional[Tuple[int, List[str]]]:
        """Detecta dinamicamente a linha de cabeçalho oficial da ANP (resiliente a mudanças de layout)."""
        limit = min(ws.max_row, max_scan_rows)
        max_cols = min(ws.max_column, 30)
        for r in range(1, limit + 1):
            row_vals = [str(ws.cell(r, c).value or "").strip().upper() for c in range(1, max_cols + 1)]
            joined = " | ".join(row_vals)
            if all(kw in joined for kw in required_keywords):
                return r, row_vals
        return None

    @staticmethod
    def parse_estados_sheet(
        data_bytes: bytes,
        source_url: str,
        target_estado: str = "MATO GROSSO DO SUL",
        target_produto: str = "OLEO DIESEL S10"
    ) -> Optional[Dict[str, Any]]:
        """Lê a planilha oficial da ANP e extrai a linha exata da UF e Combustível na aba ESTADOS."""
        if not data_bytes or len(data_bytes) < 4 or data_bytes[:2] != b"PK":
            logger.error("Buffer recebido não possui assinatura ZIP/XLSX válida.")
            return None
        if len(data_bytes) > MAX_DOWNLOAD_BYTES:
            logger.error(f"Arquivo excede o limite seguro de {MAX_DOWNLOAD_BYTES} bytes.")
            return None

        try:
            wb = openpyxl.load_workbook(io.BytesIO(data_bytes), data_only=True)
        except Exception as e:
            logger.error(f"Erro ao abrir arquivo Excel: {e}")
            return None

        if "ESTADOS" not in wb.sheetnames:
            logger.warning(f"Aba 'ESTADOS' não encontrada. Abas disponíveis: {wb.sheetnames}")
            return None

        ws = wb["ESTADOS"]

        detected = OfficialANPParser._detect_header_row(ws, ("PRODUTO", "ESTADO"))
        if not detected:
            detected = OfficialANPParser._detect_header_row(ws, ("DATA INICIAL", "PRODUTO"))
        if not detected:
            logger.error("Cabeçalho da aba 'ESTADOS' não localizado nas primeiras 30 linhas (possível mudança estrutural ANP).")
            return None

        header_row, headers = detected

        col_ini, col_fim, col_est, col_prod, col_postos, col_medio, col_min, col_max = (
            None, None, None, None, None, None, None, None
        )

        for i, h in enumerate(headers):
            if "DATA INICIAL" in h: col_ini = i + 1
            elif "DATA FINAL" in h: col_fim = i + 1
            elif "ESTADO" in h: col_est = i + 1
            elif "PRODUTO" in h: col_prod = i + 1
            elif "POSTOS" in h: col_postos = i + 1
            elif "MÉDIO" in h or "MEDIO" in h: col_medio = i + 1
            elif "MÍNIMO" in h or "MINIMO" in h: col_min = i + 1
            elif "MÁXIMO" in h or "MAXIMO" in h: col_max = i + 1

        if not (col_est and col_prod and col_medio):
            logger.error("Colunas essenciais (ESTADO, PRODUTO, PREÇO MÉDIO) ausentes na aba ESTADOS.")
            return None

        target_est_norm = target_estado.upper()
        if "MS" == target_est_norm:
            target_est_norm = "MATO GROSSO DO SUL"

        for r in range(header_row + 1, ws.max_row + 1):
            val_est = str(ws.cell(r, col_est).value or "").strip().upper()
            val_prod = str(ws.cell(r, col_prod).value or "").strip().upper()

            if target_est_norm in val_est and ("S10" in val_prod or "S-10" in val_prod):
                d_ini = ws.cell(r, col_ini or 1).value
                d_fim = ws.cell(r, col_fim or 2).value
                postos = ws.cell(r, col_postos or 6).value
                p_med = ws.cell(r, col_medio).value
                p_min = ws.cell(r, col_min).value if col_min else p_med
                p_max = ws.cell(r, col_max).value if col_max else p_med

                if isinstance(d_ini, datetime): d_ini = d_ini.date()
                if isinstance(d_fim, datetime): d_fim = d_fim.date()

                s_ini = d_ini.isoformat() if hasattr(d_ini, "isoformat") else str(d_ini)[:10]
                s_fim = d_fim.isoformat() if hasattr(d_fim, "isoformat") else str(d_fim)[:10]

                try:
                    p_med_flt = round(float(p_med), 4) if p_med is not None else None
                    p_min_flt = round(float(p_min), 4) if p_min is not None and p_min != "" else p_med_flt
                    p_max_flt = round(float(p_max), 4) if p_max is not None and p_max != "" else p_med_flt
                    num_postos = max(0, int(postos)) if postos else 0
                except (ValueError, TypeError):
                    logger.warning(f"Valores numéricos malformados na linha {r} da aba ESTADOS; ignorando linha.")
                    continue

                if not is_valid_diesel_price_triple(p_med_flt, p_min_flt, p_max_flt):
                    logger.warning(
                        f"Preço fora dos limites de sanidade em ESTADOS (med={p_med_flt}, min={p_min_flt}, max={p_max_flt}); rejeitado."
                    )
                    return None

                raw_hash = f"MATO GROSSO DO SUL|OLEO DIESEL S10|{s_ini}|{s_fim}|{p_med_flt:.4f}|{num_postos}"
                h_ext = hashlib.sha256(raw_hash.encode("utf-8")).hexdigest()

                return {
                    "data_inicio_semana": s_ini,
                    "data_fim_semana": s_fim,
                    "estado": "MATO GROSSO DO SUL",
                    "municipio": "MATO GROSSO DO SUL (ESTADO)",
                    "produto": "OLEO DIESEL S10",
                    "preco_medio_revenda": p_med_flt,
                    "preco_minimo": p_min_flt,
                    "preco_maximo": p_max_flt,
                    "postos_pesquisados": num_postos,
                    "fonte_url": source_url,
                    "hash_extracao": h_ext
                }
        return None

    @staticmethod
    def parse_municipios_sheet(
        data_bytes: bytes,
        source_url: str,
        target_municipio: str = "TRES LAGOAS",
        target_produto: str = "OLEO DIESEL S10"
    ) -> Optional[Dict[str, Any]]:
        """Lê a planilha oficial da ANP e extrai a linha exata do Município na aba MUNICIPIOS."""
        if not data_bytes or len(data_bytes) < 4 or data_bytes[:2] != b"PK":
            return None
        if len(data_bytes) > MAX_DOWNLOAD_BYTES:
            return None

        try:
            wb = openpyxl.load_workbook(io.BytesIO(data_bytes), data_only=True)
        except Exception as e:
            logger.error(f"Erro ao abrir arquivo Excel: {e}")
            return None

        sheet_name = next((s for s in wb.sheetnames if "MUNICIPIO" in s.upper() or "MUNICÍPIO" in s.upper()), None)
        if not sheet_name:
            logger.warning(f"Aba 'MUNICIPIOS' não encontrada. Abas disponíveis: {wb.sheetnames}")
            return None

        ws = wb[sheet_name]
        detected = OfficialANPParser._detect_header_row(ws, ("PRODUTO", "ESTADO"))
        if not detected:
            detected = OfficialANPParser._detect_header_row(ws, ("DATA INICIAL", "PRODUTO"))
        if not detected:
            logger.warning("Cabeçalho da aba 'MUNICIPIOS' não localizado dinamicamente.")
            return None

        header_row, headers = detected

        col_ini, col_fim, col_est, col_muni, col_prod, col_postos, col_medio, col_min, col_max = (
            None, None, None, None, None, None, None, None, None
        )

        for i, h in enumerate(headers):
            if "DATA INICIAL" in h: col_ini = i + 1
            elif "DATA FINAL" in h: col_fim = i + 1
            elif "ESTADO" in h: col_est = i + 1
            elif "MUNICÍPIO" in h or "MUNICIPIO" in h: col_muni = i + 1
            elif "PRODUTO" in h: col_prod = i + 1
            elif "POSTOS" in h: col_postos = i + 1
            elif "MÉDIO" in h or "MEDIO" in h: col_medio = i + 1
            elif "MÍNIMO" in h or "MINIMO" in h: col_min = i + 1
            elif "MÁXIMO" in h or "MAXIMO" in h: col_max = i + 1

        if not (col_est and col_muni and col_prod and col_medio):
            logger.warning("Colunas essenciais ausentes na aba MUNICIPIOS.")
            return None

        target_muni_norm = target_municipio.upper().replace("Ê", "E")

        for r in range(header_row + 1, ws.max_row + 1):
            val_est = str(ws.cell(r, col_est).value or "").strip().upper()
            val_muni = str(ws.cell(r, col_muni).value or "").strip().upper().replace("Ê", "E")
            val_prod = str(ws.cell(r, col_prod).value or "").strip().upper()

            is_ms = "MATO GROSSO DO SUL" in val_est or "MS" == val_est
            is_tl = target_muni_norm in val_muni
            is_diesel = "S10" in val_prod or "S-10" in val_prod

            if is_ms and is_tl and is_diesel:
                d_ini = ws.cell(r, col_ini or 1).value
                d_fim = ws.cell(r, col_fim or 2).value
                postos = ws.cell(r, col_postos or 6).value
                p_med = ws.cell(r, col_medio).value
                p_min = ws.cell(r, col_min).value if col_min else p_med
                p_max = ws.cell(r, col_max).value if col_max else p_med

                if isinstance(d_ini, datetime): d_ini = d_ini.date()
                if isinstance(d_fim, datetime): d_fim = d_fim.date()

                s_ini = d_ini.isoformat() if hasattr(d_ini, "isoformat") else str(d_ini)[:10]
                s_fim = d_fim.isoformat() if hasattr(d_fim, "isoformat") else str(d_fim)[:10]

                try:
                    p_med_flt = round(float(p_med), 4) if p_med is not None else None
                    p_min_flt = round(float(p_min), 4) if p_min is not None and p_min != "" else p_med_flt
                    p_max_flt = round(float(p_max), 4) if p_max is not None and p_max != "" else p_med_flt
                    num_postos = max(0, int(postos)) if postos else 0
                except (ValueError, TypeError):
                    continue

                if not is_valid_diesel_price_triple(p_med_flt, p_min_flt, p_max_flt):
                    logger.warning(
                        f"Preço fora dos limites de sanidade em MUNICIPIOS (med={p_med_flt}, min={p_min_flt}, max={p_max_flt}); rejeitado."
                    )
                    return None

                raw_hash = f"TRÊS LAGOAS|OLEO DIESEL S10|{s_ini}|{s_fim}|{p_med_flt:.4f}|{num_postos}"
                h_ext = hashlib.sha256(raw_hash.encode("utf-8")).hexdigest()

                return {
                    "data_inicio_semana": s_ini,
                    "data_fim_semana": s_fim,
                    "estado": "MATO GROSSO DO SUL",
                    "municipio": "TRÊS LAGOAS",
                    "produto": "OLEO DIESEL S10",
                    "preco_medio_revenda": p_med_flt,
                    "preco_minimo": p_min_flt,
                    "preco_maximo": p_max_flt,
                    "postos_pesquisados": num_postos,
                    "fonte_url": source_url,
                    "hash_extracao": h_ext
                }
        return None

    @staticmethod
    def parse_excel_historico(
        caminho_arquivo: str,
        target_estado: str = "MATO GROSSO DO SUL",
        target_produto: str = "OLEO DIESEL S10"
    ) -> List[Dict[str, Any]]:
        """Compatibilidade regressiva: lê aba ESTADOS ou aba BD de planilha Excel."""
        wb = openpyxl.load_workbook(caminho_arquivo, data_only=True)
        if "ESTADOS" in wb.sheetnames:
            with open(caminho_arquivo, "rb") as f:
                r = OfficialANPParser.parse_estados_sheet(f.read(), str(caminho_arquivo), target_estado, target_produto)
                return [r] if r else []

        if "BD" in wb.sheetnames:
            ws = wb["BD"]
            headers = [str(ws.cell(1, c).value or "").strip().upper() for c in range(1, ws.max_column + 1)]
            col_mes = next((i+1 for i, c in enumerate(headers) if any(k in c for k in ["MES", "DATA"])), 1)
            col_est = next((i+1 for i, c in enumerate(headers) if "ESTADO" in c), 2)
            col_prod = next((i+1 for i, c in enumerate(headers) if "PRODUTO" in c), 3)
            col_med = next((i+1 for i, c in enumerate(headers) if "MEDIO" in c or "MÉDIO" in c), 4)
            col_min = next((i+1 for i, c in enumerate(headers) if "MINIMO" in c or "MÍNIMO" in c), 5)
            col_max = next((i+1 for i, c in enumerate(headers) if "MAXIMO" in c or "MÁXIMO" in c), 6)
            col_postos = next((i+1 for i, c in enumerate(headers) if "POSTOS" in c), 7)

            target_est_norm = "MATO GROSSO DO SUL" if "MS" in target_estado.upper() else target_estado.upper()
            recs = []
            for r in range(2, ws.max_row + 1):
                val_est = str(ws.cell(r, col_est).value or "").strip().upper()
                val_prod = str(ws.cell(r, col_prod).value or "").strip().upper()
                if target_est_norm in val_est and ("S10" in val_prod or "S-10" in val_prod or "DIESEL" in val_prod):
                    d_val = ws.cell(r, col_mes).value
                    if not d_val: continue
                    dt = d_val if isinstance(d_val, datetime) else datetime.strptime(str(d_val)[:10], "%Y-%m-%d")
                    p_med = float(ws.cell(r, col_med).value or 0)
                    if not p_med: continue
                    p_min = float(ws.cell(r, col_min).value or p_med)
                    p_max = float(ws.cell(r, col_max).value or p_med)
                    postos = int(ws.cell(r, col_postos).value or 0)
                    recs.append({
                        "data_inicio_semana": dt.date().isoformat(),
                        "data_fim_semana": (dt.date()).isoformat(),
                        "estado": "MATO GROSSO DO SUL",
                        "produto": "OLEO DIESEL S10",
                        "preco_medio_revenda": p_med,
                        "preco_minimo": p_min,
                        "preco_maximo": p_max,
                        "postos_pesquisados": postos,
                        "fonte_url": f"EXCEL_{Path(caminho_arquivo).name}"
                    })
            return recs
        return []

# Alias para compatibilidade com suítes de testes anteriores
ANPDataParser = OfficialANPParser


# =============================================================================
# 2. WEB SCRAPER DA PÁGINA OFICIAL DA ANP
# =============================================================================
class ANPWebScraper:
    def __init__(self, page_url: str = OFICIAL_ANP_PAGE_URL, target_ano: str = DEFAULT_ANO):
        if not is_trusted_anp_url(page_url, require_xlsx=False):
            raise ValueError(f"URL de origem bloqueada por política anti-SSRF: {page_url}")
        if not re.fullmatch(r"20\d{2}", str(target_ano)):
            raise ValueError(f"Ano-alvo inválido: {target_ano}")
        self.page_url = page_url
        self.target_ano = str(target_ano)
        self.ssl_ctx = create_secure_ssl_context()
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPSHandler(context=self.ssl_ctx),
            SafeAnpRedirectHandler(),
        )

    def _fetch_bytes_with_retry(
        self,
        url: str,
        require_xlsx: bool,
        max_retries: int = 3,
        base_delay: float = 1.0,
        timeout: int = 25,
    ) -> Optional[bytes]:
        if not is_trusted_anp_url(url, require_xlsx=require_xlsx):
            logger.error(f"URL rejeitada pela allowlist anti-SSRF: {url}")
            return None

        for attempt in range(1, max_retries + 1):
            req = urllib.request.Request(url, headers=HTTP_HEADERS)
            try:
                with self.opener.open(req, timeout=timeout) as resp:
                    final_url = resp.geturl()
                    if not is_trusted_anp_url(final_url, require_xlsx=require_xlsx):
                        logger.error(f"URL final pós-redirect rejeitada: {final_url}")
                        return None
                    data = resp.read(MAX_DOWNLOAD_BYTES + 1)
                    if len(data) > MAX_DOWNLOAD_BYTES:
                        logger.error(f"Download abortado: tamanho excedeu {MAX_DOWNLOAD_BYTES} bytes em {url}")
                        return None
                    return data
            except urllib.error.HTTPError as he:
                if 400 <= he.code < 500 and he.code != 429:
                    logger.error(f"Erro HTTP {he.code} definitivo em {url}")
                    return None
                logger.warning(f"Tentativa {attempt}/{max_retries} falhou (HTTP {he.code}) em {url}")
            except Exception as e:
                logger.warning(f"Tentativa {attempt}/{max_retries} falhou em {url}: {e}")

            if attempt < max_retries:
                time.sleep(base_delay * (2 ** (attempt - 1)))
        return None

    def obter_links_planilhas_ano(self) -> List[str]:
        """Varre o HTML da página oficial e retorna os links validados das planilhas do ano alvo."""
        logger.info(f"Conectando ao portal oficial da ANP (TLS verificado): {self.page_url}")
        raw_html = self._fetch_bytes_with_retry(self.page_url, require_xlsx=False)
        if not raw_html:
            logger.error("Não foi possível obter a página oficial da ANP após tentativas.")
            return []

        html = raw_html.decode("utf-8", errors="replace")
        escaped_year = re.escape(self.target_ano)
        pattern = r'href=[\'"]([^\'"]*(?:/' + escaped_year + r'/|' + escaped_year + r')[^\'"]*resumo_semanal_lpc[^\'"]*\.xlsx)[\'"]'
        matches = re.findall(pattern, html, re.IGNORECASE)

        seen = set()
        links = []
        for m in matches:
            candidate = m.strip()
            if candidate.startswith("/"):
                candidate = f"https://{ALLOWED_ANP_HOST}{candidate}"
            elif not candidate.startswith("http://") and not candidate.startswith("https://"):
                candidate = f"https://{ALLOWED_ANP_HOST}/{candidate}"

            if not is_trusted_anp_url(candidate, require_xlsx=True):
                logger.warning(f"Link externo/inseguro descartado (anti-SSRF): {candidate}")
                continue

            if candidate not in seen and self.target_ano in candidate:
                seen.add(candidate)
                links.append(candidate)

        logger.info(f"Encontradas {len(links)} planilhas validadas de {self.target_ano} no portal.")
        return links

    @staticmethod
    def extrair_data_inicio_url(url: str) -> Optional[str]:
        m = re.search(r"(20\d{2})[_-](\d{2})[_-](\d{2})", url)
        if not m:
            return None
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"

    def baixar_arquivo(self, url: str) -> Optional[bytes]:
        """Faz o download seguro e limitado de uma planilha oficial da ANP em memória."""
        data = self._fetch_bytes_with_retry(url, require_xlsx=True)
        if data and data[:2] != b"PK":
            logger.error(f"Arquivo baixado de {url} não é um XLSX válido.")
            return None
        return data


# =============================================================================
# 3. CLIENTE SUPABASE REST (COM SUPORTE A ON_CONFLICT)
# =============================================================================
class SupabaseSync:
    def __init__(self, url: str = SUPABASE_URL, key: str = SUPABASE_KEY):
        self.url = url.rstrip("/")
        self.key = key
        self.ssl_ctx = create_secure_ssl_context()
        self.headers = {
            "apikey": self.key,
            "Authorization": f"Bearer {self.key}",
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates"
        }

    def obter_escopos_existentes(self, ano: str = DEFAULT_ANO) -> Tuple[Dict[str, set], bool]:
        """Retorna (mapa {data_inicio_semana: {'MS', 'TRES_LAGOAS'}}, suporta_municipio)."""
        if not self.url or not self.key:
            return {}, True
        safe_ano = ano if re.fullmatch(r"20\d{2}", str(ano)) else DEFAULT_ANO
        endpoint = f"{self.url}/rest/v1/historico_anp?select=*&data_inicio_semana=gte.{safe_ano}-01-01"
        try:
            req = urllib.request.Request(
                endpoint,
                headers={"apikey": self.key, "Authorization": f"Bearer {self.key}"},
                method="GET"
            )
            with urllib.request.urlopen(req, context=self.ssl_ctx, timeout=20) as resp:
                rows = json.loads(resp.read().decode("utf-8"))
                suporta_municipio = (not rows) or ("municipio" in rows[0])
                mapa: Dict[str, set] = {}
                for row in rows or []:
                    d_ini = str(row.get("data_inicio_semana") or "")[:10]
                    if not d_ini:
                        continue
                    muni = str(row.get("municipio") or "").upper()
                    escopo = "TRES_LAGOAS" if ("TRÊS LAGOAS" in muni or "TRES LAGOAS" in muni) else "MS"
                    mapa.setdefault(d_ini, set()).add(escopo)
                return mapa, suporta_municipio
        except Exception as e:
            logger.warning(f"Não foi possível consultar semanas existentes no Supabase: {e}")
            return {}, True

    def _post_upsert(self, endpoint: str, payload: List[Dict[str, Any]]) -> Tuple[bool, int, str]:
        req = urllib.request.Request(
            endpoint,
            data=json.dumps(payload).encode("utf-8"),
            headers=self.headers,
            method="POST"
        )
        try:
            with urllib.request.urlopen(req, context=self.ssl_ctx, timeout=30) as resp:
                return resp.status in (200, 201, 204), resp.status, ""
        except urllib.error.HTTPError as he:
            body = he.read().decode("utf-8", errors="replace")[:300]
            return False, he.code, body
        except Exception as e:
            return False, 0, str(e)

    def upsert_registros(self, registros: List[Dict[str, Any]]) -> Tuple[int, Optional[str]]:
        """Insere ou atualiza registros de semanas no Supabase com fallback seguro de constraint."""
        if not registros:
            return 0, "Lista vazia"
        if not self.url or not self.key:
            return 0, "Supabase não configurado"

        endpoint = f"{self.url}/rest/v1/historico_anp?on_conflict=data_inicio_semana,estado,municipio,produto"
        ok, status, err_body = self._post_upsert(endpoint, registros)
        if ok:
            return len(registros), None

        # Fallback 1: Schema legado sem colunas 'municipio'/'regiao' (PGRST204)
        if status == 400 and ("PGRST204" in err_body or "schema cache" in err_body):
            logger.warning("Schema legado detectado (sem coluna 'municipio'). Salvando registros de MS no formato compatível...")
            ms_legacy = []
            for r in registros:
                if "TRÊS LAGOAS" in str(r.get("municipio") or "").upper():
                    continue
                item = {k: v for k, v in r.items() if k not in ("municipio", "regiao")}
                ms_legacy.append(item)
            if ms_legacy:
                legacy_ep = f"{self.url}/rest/v1/historico_anp?on_conflict=data_inicio_semana,estado,produto"
                ok_l, status_l, err_l = self._post_upsert(legacy_ep, ms_legacy)
                if ok_l:
                    return len(ms_legacy), None
                return 0, f"HTTP {status_l}: {err_l}"

        # Fallback 2: Constraint única composta com município ausente (42P10)
        if status == 400 and ("42P10" in err_body or "ON CONFLICT" in err_body):
            logger.warning("Constraint única composta com município ausente no banco; tentando fallback por hash_extracao...")
            fallback_hash = f"{self.url}/rest/v1/historico_anp?on_conflict=hash_extracao"
            ok_h, status_h, err_h = self._post_upsert(fallback_hash, registros)
            if ok_h:
                return len(registros), None

            ms_only = [r for r in registros if "TRÊS LAGOAS" not in str(r.get("municipio") or "").upper()]
            if ms_only:
                legacy_ep = f"{self.url}/rest/v1/historico_anp?on_conflict=data_inicio_semana,estado,produto"
                ok_l, _, _ = self._post_upsert(legacy_ep, ms_only)
                if ok_l:
                    return len(ms_only), "Constraint de município pendente (execute database/06_corrigir_unique_municipio_anp.sql); registros MS salvos."
            return 0, f"HTTP {status_h}: {err_h}"

        return 0, f"HTTP {status}: {err_body}"

    def consultar_painel_gatilhos(self) -> List[Dict[str, Any]]:
        """Consulta o estado dos contratos na view analítica."""
        if not self.url or not self.key:
            return []
        endpoint = f"{self.url}/rest/v1/vw_painel_gatilhos?select=*"
        try:
            req = urllib.request.Request(
                endpoint,
                headers={"apikey": self.key, "Authorization": f"Bearer {self.key}"},
                method="GET"
            )
            with urllib.request.urlopen(req, context=self.ssl_ctx, timeout=15) as resp:
                data = resp.read().decode("utf-8")
                return json.loads(data)
        except Exception as e:
            logger.error(f"Erro ao consultar view: {e}")
            return []


# =============================================================================
# 4. RELATÓRIO EXECUTIVO E GITHUB SUMMARY
# =============================================================================
def imprimir_relatorio(contratos: List[Dict[str, Any]]):
    print("\n" + "=" * 78)
    print("     PAINEL OFICIAL DE GATILHOS DE DIESEL (S-10 MS - EXCLUSIVO 2026)")
    print("=" * 78)
    if not contratos:
        print(" [!] Nenhum contrato ativo monitorado ou Supabase inacessível.")
        print("=" * 78)
        return

    for c in contratos:
        codigo = c.get("codigo_contrato", "N/D")
        cliente = c.get("cliente_nome", "N/D")
        p0 = float(c.get("preco_base_p0") or 0)
        p1 = float(c.get("preco_atual_p1") or 0)
        sem_fim = c.get("semana_anp_fim", "N/D")
        var_bruta = float(c.get("variacao_diesel_bruta_perc") or 0)
        impacto = float(c.get("impacto_ponderado_perc") or 0)
        fator = float(c.get("fator_atualizacao_sugerido") or 1.0)
        status = c.get("status_gatilho", "MONITORAMENTO_NORMAL")

        print(f"\n▶ CONTRATO: {codigo} | CLIENTE: {cliente}")
        print(f"  * Preço Base (P0):        R$ {p0:,.4f}")
        print(f"  * Preço Apurado ANP (P1): R$ {p1:,.4f}  (Semana: {sem_fim})")
        print(f"  * Variação Diesel:        {var_bruta:+.2f}%")
        print(f"  * Impacto na Tarifa:      {impacto:+.2f}%")
        print(f"  * Fator Multiplicador:    {fator:.4f}")

        if status == "APTO_REAJUSTE":
            print("  * SITUAÇÃO:                🔴 [GATILHO ATINGIDO - APTO PARA REAJUSTE]")
        else:
            print("  * SITUAÇÃO:                🟢 [MONITORAMENTO NORMAL]")

    print("\n" + "=" * 78)


def emitir_github_summary(registros_novos: int, contratos: List[Dict[str, Any]]):
    summary_path = os.getenv("GITHUB_STEP_SUMMARY")
    if not summary_path:
        return
    try:
        with open(summary_path, "a", encoding="utf-8") as f:
            f.write("### ⛽ Robô Extrator Oficial ANP - Execução Concluída\n\n")
            f.write(f"- **Data/Hora:** {datetime.now().strftime('%d/%m/%Y %H:%M:%S UTC')}\n")
            f.write(f"- **Semanas Processadas (2026):** {registros_novos}\n\n")
            if contratos:
                f.write("| Contrato | Cliente | P0 (Base) | P1 (ANP 2026) | Variação Diesel | Impacto Tarifa | Fator | Status |\n")
                f.write("| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |\n")
                for c in contratos:
                    st = "🔴 **APTO**" if c.get("status_gatilho") == "APTO_REAJUSTE" else "🟢 Normal"
                    f.write(
                        f"| {c.get('codigo_contrato')} | {c.get('cliente_nome')} "
                        f"| R$ {float(c.get('preco_base_p0') or 0):.4f} "
                        f"| R$ {float(c.get('preco_atual_p1') or 0):.4f} "
                        f"| {float(c.get('variacao_diesel_bruta_perc') or 0):+.2f}% "
                        f"| {float(c.get('impacto_ponderado_perc') or 0):+.2f}% "
                        f"| {c.get('fator_atualizacao_sugerido')} | {st} |\n"
                    )
                f.write("\n")
    except Exception as e:
        logger.warning(f"Erro ao escrever GitHub Step Summary: {e}")


# =============================================================================
# 5. CLI PRINCIPAL
# =============================================================================
def main():
    parser = argparse.ArgumentParser(
        description="Robô Extrator Oficial ANP - Levantamento de Preços de Combustíveis (2026)"
    )
    parser.add_argument(
        "--mode",
        choices=["sync-missing", "latest", "all-2026", "status", "file"],
        default="sync-missing",
        help="Modo: 'sync-missing' (padrão: detecta e baixa todas as semanas faltantes + mais recente), 'latest', 'all-2026', 'status', 'file'"
    )
    parser.add_argument("--file", type=str, default=None, help="Caminho para arquivo Excel local")
    parser.add_argument("--dry-run", action="store_true", help="Não grava no banco de dados")
    args = parser.parse_args()

    print("=" * 78)
    print(" >>> ROBÔ EXTRATOR OFICIAL ANP - MONITORAMENTO 2026 (CASAGRANDE) <<<")
    print(f" Modo: {args.mode.upper()} | Ano Alvo: {DEFAULT_ANO} | UF: MATO GROSSO DO SUL")
    print("=" * 78)

    db = SupabaseSync()

    # MODO 1: STATUS
    if args.mode == "status":
        contratos = db.consultar_painel_gatilhos()
        imprimir_relatorio(contratos)
        return

    registros = []

    # MODO 2: ARQUIVO LOCAL
    if args.mode == "file":
        if not args.file or not Path(args.file).exists():
            logger.error(f"Arquivo não informado ou inexistente: {args.file}")
            sys.exit(1)
        with open(args.file, "rb") as f:
            rec = OfficialANPParser.parse_estados_sheet(f.read(), f"FILE_{Path(args.file).name}")
            if rec:
                registros.append(rec)

    # MODO 3: SYNC-MISSING (Detecta lacunas), LATEST (Última semana) OU ALL-2026 (Todas)
    elif args.mode in ("sync-missing", "latest", "all-2026"):
        scraper = ANPWebScraper(page_url=OFICIAL_ANP_PAGE_URL, target_ano=DEFAULT_ANO)
        links = scraper.obter_links_planilhas_ano()

        if not links:
            logger.error("Nenhuma planilha de 2026 localizada na página da ANP.")
            sys.exit(1)

        if args.mode == "latest":
            links_para_processar = [links[0]]
        elif args.mode == "all-2026":
            links_para_processar = links
        else:
            existentes, suporta_municipio = db.obter_escopos_existentes(DEFAULT_ANO)
            links_para_processar = []
            for idx_l, link_url in enumerate(links):
                if idx_l == 0:
                    links_para_processar.append(link_url)
                    continue
                d_ini = ANPWebScraper.extrair_data_inicio_url(link_url)
                if not d_ini:
                    links_para_processar.append(link_url)
                    continue
                escopos = existentes.get(d_ini, set())
                completo = ("MS" in escopos and "TRES_LAGOAS" in escopos) if suporta_municipio else ("MS" in escopos)
                if not completo:
                    links_para_processar.append(link_url)

        logger.info(f"Processando {len(links_para_processar)} planilha(s) de {len(links)} encontradas no portal...")

        for idx, link in enumerate(links_para_processar):
            logger.info(f"[{idx+1}/{len(links_para_processar)}] Baixando: {link.split('/')[-1]}")
            conteudo = scraper.baixar_arquivo(link)
            if conteudo:
                rec_ms = OfficialANPParser.parse_estados_sheet(conteudo, link)
                if rec_ms and rec_ms["preco_medio_revenda"]:
                    registros.append(rec_ms)
                    logger.info(
                        f" -> MS: {rec_ms['data_inicio_semana']} a {rec_ms['data_fim_semana']} | R$ {rec_ms['preco_medio_revenda']:.2f}"
                    )

                rec_tl = OfficialANPParser.parse_municipios_sheet(conteudo, link)
                if rec_tl and rec_tl["preco_medio_revenda"]:
                    registros.append(rec_tl)
                    logger.info(
                        f" -> Três Lagoas: {rec_tl['data_inicio_semana']} a {rec_tl['data_fim_semana']} | R$ {rec_tl['preco_medio_revenda']:.2f}"
                    )
                else:
                    logger.warning(
                        f" -> Aviso integridade: Município de Três Lagoas ausente na aba MUNICIPIOS de {link.split('/')[-1]} (nenhum preço sintético foi gerado)."
                    )

    logger.info(f"Total de semanas oficiais extraídas com sucesso: {len(registros)}")

    # Ingestão no Supabase
    total_salvo = 0
    if registros and not args.dry_run:
        logger.info("Enviando dados para o Supabase...")
        total_salvo, erro = db.upsert_registros(registros)
        if erro:
            logger.error(f"Erro ao salvar no banco: {erro}")
        else:
            logger.info(f"SUCESSO: {total_salvo} registro(s) gravado(s)/atualizado(s) no Supabase!")
    elif args.dry_run:
        logger.info("[DRY-RUN] Simulação concluída. Nenhuma alteração gravada.")
        total_salvo = len(registros)

    # Avaliação de Gatilhos e Resumo
    contratos = db.consultar_painel_gatilhos()
    imprimir_relatorio(contratos)
    emitir_github_summary(total_salvo, contratos)
    print("\n[OK] Execução concluída.")


if __name__ == "__main__":
    main()
