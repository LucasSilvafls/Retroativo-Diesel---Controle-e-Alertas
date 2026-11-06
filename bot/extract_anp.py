#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
SISTEMA RETROATIVO AUTOMÁTICO - ROBÔ EXTRATOR ANP (ETAPA 3)
Cliente Piloto: Eldorado Brasil Celulose | Operador: Casagrande Locações
=============================================================================
Funções:
1. Extração contínua e automatizada das pesquisas de combustíveis da ANP.
2. Normalização e agregação semanal (Domingo a Sábado) por Estado e Produto.
3. Ingestão idempotente (UPSERT) na tabela `public.historico_anp` via Supabase API.
4. Suporte a fallback: Ingestão de arquivos oficiais locais (.xlsx e .csv).
5. Avaliação imediata da view analítica `public.vw_painel_gatilhos`.
6. Integração com GitHub Actions para disparo semanal programado (cron).
"""

import os
import sys
import argparse
import hashlib
import json
import logging
from datetime import datetime, timedelta, date
from pathlib import Path
from typing import Dict, List, Optional, Tuple, Any

# Garantir UTF-8 no stdout (especialmente no Windows)
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

# Configurar Logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S"
)
logger = logging.getLogger("anp_extractor")

# =============================================================================
# 1. CARREGAMENTO DE VARIÁVEIS DE AMBIENTE
# =============================================================================
def carregar_env() -> Dict[str, str]:
    """Carrega as variáveis do arquivo .env sem exigir pacotes externos."""
    pastas_busca = [
        Path.cwd(),
        Path(__file__).resolve().parent.parent,
        Path(__file__).resolve().parent,
    ]
    env_vars = {}
    for pasta in pastas_busca:
        env_file = pasta / ".env"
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
                logger.warning(f"Erro ao ler .env em {pasta}: {e}")
    return env_vars

carregar_env()

# URLs e Configurações padrão
DEFAULT_ANP_URL = os.getenv(
    "ANP_DATA_SOURCE_URL",
    "https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/shpc/dsas/ca/ca-ultimas-semanas.csv"
)
DEFAULT_ESTADO = os.getenv("NEXT_PUBLIC_DEFAULT_ESTADO", "MATO GROSSO DO SUL")
DEFAULT_PRODUTO = os.getenv("NEXT_PUBLIC_DEFAULT_PRODUTO", "OLEO DIESEL S10")

SUPABASE_URL = os.getenv("NEXT_PUBLIC_SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "")

# Dependências HTTP e Dados
try:
    import requests
except ImportError:
    logger.error("Pacote 'requests' não encontrado. Instale com: pip install requests")
    sys.exit(1)

try:
    import pandas as pd
except ImportError:
    pd = None
    logger.warning("Pacote 'pandas' não encontrado. Suporte a Excel (.xlsx) ficará limitado.")


# =============================================================================
# 2. FUNÇÕES AUXILIARES DE NORMALIZAÇÃO E CALCULO TEMPORAL
# =============================================================================
def normalizar_texto(texto: Any) -> str:
    """Remove espaços extras, acentos comuns e converte para maiúsculo."""
    if texto is None:
        return ""
    s = str(texto).strip().upper()
    substituicoes = {
        "Á": "A", "À": "A", "Ã": "A", "Â": "A", "Ä": "A",
        "É": "E", "È": "E", "Ê": "E", "Ë": "E",
        "Í": "I", "Ì": "I", "Î": "I", "Ï": "I",
        "Ó": "O", "Ò": "O", "Õ": "O", "Ô": "O", "Ö": "O",
        "Ú": "U", "Ù": "U", "Û": "U", "Ü": "U",
        "Ç": "C"
    }
    for orig, dest in substituicoes.items():
        s = s.replace(orig, dest)
    return s

def normalizar_estado(uf_ou_nome: str) -> str:
    """Mapeia sigla para nome completo oficial ou vice-versa."""
    n = normalizar_texto(uf_ou_nome)
    mapa_uf = {
        "MS": "MATO GROSSO DO SUL",
        "MATO GROSSO DO SUL": "MATO GROSSO DO SUL",
        "MT": "MATO GROSSO",
        "SP": "SAO PAULO",
        "PR": "PARANA",
        "GO": "GOIAS",
        "MG": "MINAS GERAIS"
    }
    return mapa_uf.get(n, n)

def normalizar_produto(produto: str) -> str:
    """Padroniza a denominação do produto de diesel."""
    n = normalizar_texto(produto)
    if "S10" in n or "S-10" in n:
        return "OLEO DIESEL S10"
    if "DIESEL" in n:
        return "OLEO DIESEL"
    return n

def obter_limites_semana_anp(data_ref: datetime) -> Tuple[date, date]:
    """
    Retorna (data_inicio_semana, data_fim_semana) segundo o padrão ANP.
    A pesquisa semanal da ANP abrange de Domingo a Sábado.
    Em Python: Segunda=0, Terça=1, ..., Sábado=5, Domingo=6.
    """
    weekday = data_ref.weekday()
    dias_para_domingo = (weekday + 1) % 7
    inicio_domingo = data_ref.date() - timedelta(days=dias_para_domingo)
    fim_sabado = inicio_domingo + timedelta(days=6)
    return inicio_domingo, fim_sabado

def gerar_hash_extracao(estado: str, produto: str, inicio: date, fim: date, preco_medio: float, postos: int) -> str:
    """Gera hash SHA-256 único determinístico para idempotência e auditoria."""
    raw = f"{estado}|{produto}|{inicio.isoformat()}|{fim.isoformat()}|{preco_medio:.4f}|{postos}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()

def converter_para_float(valor: Any) -> Optional[float]:
    """Converte números formatados em padrão brasileiro (ex: '6,44' ou 6.44) para float."""
    if valor is None:
        return None
    if isinstance(valor, (int, float)):
        if pd and pd.isna(valor):
            return None
        return float(valor)
    s = str(valor).strip()
    if not s or s == "-" or s.lower() == "nan":
        return None
    s = s.replace(".", "").replace(",", ".") if "," in s else s
    try:
        return float(s)
    except ValueError:
        return None


# =============================================================================
# 3. PARSERS DE DADOS (CSV DADOS ABERTOS E EXCEL FALLBACK)
# =============================================================================
class ANPDataParser:
    """Processador de arquivos de preços da ANP (Microdados e Séries Consolidadas)."""

    @staticmethod
    def parse_microdados_csv(
        conteudo_ou_path: Any,
        target_estado: str = "MATO GROSSO DO SUL",
        target_produto: str = "OLEO DIESEL S10",
        fonte_url: str = "ANP_DADOS_ABERTOS_CSV"
    ) -> List[Dict[str, Any]]:
        """
        Lê microdados da ANP por posto pesquisado (ca-ultimas-semanas.csv).
        Agrupa os registros por semana (Domingo a Sábado) e calcula médias.
        """
        logger.info(f"Processando microdados CSV para Estado='{target_estado}', Produto='{target_produto}'...")
        
        # Leitura com Pandas se disponível, ou fallback para CSV nativo
        if pd is None:
            raise RuntimeError("Pandas é necessário para processar microdados CSV.")

        # Identificar separador e encoding
        encodings = ["utf-8", "latin1", "cp1252"]
        df = None
        for enc in encodings:
            try:
                df = pd.read_csv(conteudo_ou_path, sep=";", encoding=enc, dtype=str)
                if len(df.columns) <= 1:
                    df = pd.read_csv(conteudo_ou_path, sep=",", encoding=enc, dtype=str)
                break
            except Exception:
                continue

        if df is None:
            raise ValueError("Não foi possível decodificar o arquivo CSV fornecido.")

        # Normalizar nomes de colunas
        df.columns = [normalizar_texto(c) for c in df.columns]

        # Mapeamento dinâmico e preciso de colunas
        col_estado = None
        for k in ["ESTADO - SIGLA", "ESTADO", "UF"]:
            col_estado = next((c for c in df.columns if k in c and "REGIAO" not in c), None)
            if col_estado:
                break
        if not col_estado:
            col_estado = next((c for c in df.columns if "SIGLA" in c and "REGIAO" not in c), None)

        col_produto = next((c for c in df.columns if "PRODUTO" in c or "COMBUSTIVEL" in c), None)
        col_data = next((c for c in df.columns if any(k in c for k in ["DATA DA COLETA", "DATA_COLETA", "DATA"])), None)
        col_valor = next((c for c in df.columns if any(k in c for k in ["VALOR DE VENDA", "VALOR_VENDA", "PRECO MEDIO", "PRECO"])), None)

        if not all([col_estado, col_produto, col_data, col_valor]):
            raise ValueError(f"Colunas obrigatórias não encontradas no CSV. Encontradas: {list(df.columns)}")

        # Normalizar e filtrar
        df["ESTADO_NORM"] = df[col_estado].apply(normalizar_estado)
        df["PRODUTO_NORM"] = df[col_produto].apply(normalizar_produto)
        
        target_estado_norm = normalizar_estado(target_estado)
        target_produto_norm = normalizar_produto(target_produto)

        df_filtrado = df[
            (df["ESTADO_NORM"] == target_estado_norm) & 
            (df["PRODUTO_NORM"] == target_produto_norm)
        ].copy()

        logger.info(f"Linhas correspondentes encontradas: {len(df_filtrado)}")
        if df_filtrado.empty:
            return []

        # Converter valores e datas
        df_filtrado["VALOR_FLOAT"] = df_filtrado[col_valor].apply(converter_para_float)
        df_filtrado = df_filtrado.dropna(subset=["VALOR_FLOAT"])

        # Identificar semana de cada data
        def extrair_semana(d_str):
            try:
                # Tenta formatos DD/MM/YYYY ou YYYY-MM-DD
                if "/" in str(d_str):
                    dt = datetime.strptime(str(d_str).strip(), "%d/%m/%Y")
                else:
                    dt = datetime.strptime(str(d_str).strip()[:10], "%Y-%m-%d")
                return obter_limites_semana_anp(dt)
            except Exception:
                return (None, None)

        semanas = df_filtrado[col_data].apply(extrair_semana)
        df_filtrado["DATA_INICIO"] = [s[0] for s in semanas]
        df_filtrado["DATA_FIM"] = [s[1] for s in semanas]
        df_filtrado = df_filtrado.dropna(subset=["DATA_INICIO", "DATA_FIM"])

        # Agrupar por semana
        registros_agrupados = []
        for (inicio, fim), grupo in df_filtrado.groupby(["DATA_INICIO", "DATA_FIM"]):
            precos = grupo["VALOR_FLOAT"].tolist()
            preco_medio = round(float(grupo["VALOR_FLOAT"].mean()), 4)
            preco_min = round(float(grupo["VALOR_FLOAT"].min()), 4)
            preco_max = round(float(grupo["VALOR_FLOAT"].max()), 4)
            postos = len(precos)

            h = gerar_hash_extracao(target_estado_norm, target_produto_norm, inicio, fim, preco_medio, postos)

            registros_agrupados.append({
                "data_inicio_semana": inicio.isoformat(),
                "data_fim_semana": fim.isoformat(),
                "estado": target_estado_norm,
                "produto": target_produto_norm,
                "preco_medio_revenda": preco_medio,
                "preco_minimo": preco_min,
                "preco_maximo": preco_max,
                "postos_pesquisados": postos,
                "fonte_url": fonte_url,
                "hash_extracao": h
            })

        logger.info(f"Total de {len(registros_agrupados)} semana(s) consolidada(s).")
        return registros_agrupados

    @staticmethod
    def parse_excel_historico(
        caminho_arquivo: str,
        target_estado: str = "MATO GROSSO DO SUL",
        target_produto: str = "OLEO DIESEL S10"
    ) -> List[Dict[str, Any]]:
        """
        Lê a planilha oficial de histórico consolidado (ex: '2026 05 06 Histórico Diesel ANP MS.xlsx').
        Extrai as séries temporais da aba 'BD'.
        """
        if pd is None:
            raise RuntimeError("Pandas e openpyxl são necessários para ler planilhas Excel (.xlsx).")

        p = Path(caminho_arquivo)
        if not p.exists():
            raise FileNotFoundError(f"Arquivo não encontrado: {caminho_arquivo}")

        logger.info(f"Lendo planilha Excel histórica: {p.name}...")
        df = pd.read_excel(caminho_arquivo, sheet_name="BD")

        # Normalizar nomes de colunas
        df.columns = [normalizar_texto(c) for c in df.columns]

        col_mes = next((c for c in df.columns if any(k in c for k in ["MES", "DATA"])), None)
        col_estado = next((c for c in df.columns if "ESTADO" in c), None)
        col_produto = next((c for c in df.columns if "PRODUTO" in c), None)
        col_medio = next((c for c in df.columns if "PRECO MEDIO" in c), None)
        col_min = next((c for c in df.columns if "PRECO MINIMO" in c), None)
        col_max = next((c for c in df.columns if "PRECO MAXIMO" in c), None)
        col_postos = next((c for c in df.columns if "POSTOS" in c), None)

        if not all([col_mes, col_estado, col_produto, col_medio]):
            raise ValueError("Colunas essenciais (MÊS, ESTADO, PRODUTO, PREÇO MÉDIO) não identificadas na aba BD.")

        df["ESTADO_NORM"] = df[col_estado].apply(normalizar_estado)
        df["PRODUTO_NORM"] = df[col_produto].apply(normalizar_produto)

        target_estado_norm = normalizar_estado(target_estado)
        target_produto_norm = normalizar_produto(target_produto)

        df_filtrado = df[
            (df["ESTADO_NORM"] == target_estado_norm) & 
            (df["PRODUTO_NORM"] == target_produto_norm)
        ].copy()

        logger.info(f"Registros encontrados para {target_estado_norm} / {target_produto_norm}: {len(df_filtrado)}")

        registros = []
        for _, row in df_filtrado.iterrows():
            d_val = row[col_mes]
            if pd.isna(d_val):
                continue
            
            # Interpretar data
            if isinstance(d_val, (datetime, pd.Timestamp)):
                dt = d_val.to_pydatetime()
            else:
                try:
                    dt = datetime.strptime(str(d_val)[:10], "%Y-%m-%d")
                except Exception:
                    continue

            # Se for data mensal (dia 1), define o período de 7 dias ou do mês
            data_inicio = dt.date()
            data_fim = data_inicio + timedelta(days=6)

            preco_medio = converter_para_float(row[col_medio])
            if preco_medio is None:
                continue

            preco_min = converter_para_float(row.get(col_min)) or preco_medio
            preco_max = converter_para_float(row.get(col_max)) or preco_medio
            
            postos_val = row.get(col_postos)
            postos = int(converter_para_float(postos_val) or 0)

            h = gerar_hash_extracao(target_estado_norm, target_produto_norm, data_inicio, data_fim, preco_medio, postos)

            registros.append({
                "data_inicio_semana": data_inicio.isoformat(),
                "data_fim_semana": data_fim.isoformat(),
                "estado": target_estado_norm,
                "produto": target_produto_norm,
                "preco_medio_revenda": preco_medio,
                "preco_minimo": preco_min,
                "preco_maximo": preco_max,
                "postos_pesquisados": postos,
                "fonte_url": f"EXCEL_HISTORICO_{p.name}",
                "hash_extracao": h
            })

        logger.info(f"Processamento concluído: {len(registros)} registros gerados da planilha.")
        return registros


# =============================================================================
# 4. CLIENTE SUPABASE (INGESTÃO VIA REST POSTGREST E CONSULTAS)
# =============================================================================
class SupabaseClient:
    """Cliente HTTP direto para o Supabase REST API (sem exigir lib C externa)."""

    def __init__(self, url: str = SUPABASE_URL, key: str = SUPABASE_KEY):
        self.url = url.rstrip("/")
        self.key = key
        self.headers = {
            "apikey": self.key,
            "Authorization": f"Bearer {self.key}",
            "Content-Type": "application/json"
        }

    def is_configured(self) -> bool:
        return bool(self.url and self.key and "seu-projeto" not in self.url)

    def upsert_historico_anp(self, registros: List[Dict[str, Any]]) -> Tuple[int, List[str]]:
        """
        Executa UPSERT idempotente na tabela `historico_anp`.
        Utiliza a constraint única (data_inicio_semana, estado, produto).
        """
        if not registros:
            logger.info("Nenhum registro para gravar.")
            return 0, []

        if not self.is_configured():
            logger.error("Credenciais do Supabase não configuradas no .env!")
            return 0, ["Credenciais ausentes"]

        endpoint = f"{self.url}/rest/v1/historico_anp?on_conflict=data_inicio_semana,estado,produto"
        headers = {
            **self.headers,
            "Prefer": "resolution=merge-duplicates,return=representation"
        }

        # Enviar em lotes de até 100 registros para evitar payload excessivo
        lote_tam = 100
        total_salvo = 0
        erros = []

        for i in range(0, len(registros), lote_tam):
            lote = registros[i:i + lote_tam]
            try:
                resp = requests.post(endpoint, headers=headers, json=lote, timeout=30)
                if resp.status_code in (200, 201):
                    resultado = resp.json()
                    total_salvo += len(resultado)
                    logger.info(f"Lote {i//lote_tam + 1}: {len(resultado)} registros upsertados com sucesso.")
                else:
                    msg = f"HTTP {resp.status_code}: {resp.text[:120]}"
                    logger.error(f"Falha ao enviar lote {i//lote_tam + 1}: {msg}")
                    erros.append(msg)
            except Exception as e:
                logger.error(f"Exceção ao comunicar com Supabase: {e}")
                erros.append(str(e))

        return total_salvo, erros

    def consultar_painel_gatilhos(self) -> List[Dict[str, Any]]:
        """Consulta a view `vw_painel_gatilhos` em tempo real."""
        if not self.is_configured():
            logger.warning("Supabase não configurado para consulta de gatilhos.")
            return []

        endpoint = f"{self.url}/rest/v1/vw_painel_gatilhos?select=*"
        try:
            resp = requests.get(endpoint, headers=self.headers, timeout=15)
            if resp.status_code == 200:
                return resp.json()
            else:
                logger.error(f"Erro ao consultar view de gatilhos (HTTP {resp.status_code}): {resp.text}")
                return []
        except Exception as e:
            logger.error(f"Erro de conexão na consulta de gatilhos: {e}")
            return []


# =============================================================================
# 5. GERADOR DE RELATÓRIO EXECUTIVO E MONITORAMENTO DE GATILHOS
# =============================================================================
def exibir_relatorio_gatilhos(contratos: List[Dict[str, Any]]) -> str:
    """Formata e imprime o estado atual dos contratos e gatilhos de combustível."""
    linhas = []
    linhas.append("=" * 78)
    linhas.append("           PAINEL EXECUTIVO DE GATILHOS DE DIESEL (TEMPO REAL)")
    linhas.append("=" * 78)

    if not contratos:
        linhas.append(" [!] Nenhum contrato ativo monitorado no momento.")
        linhas.append("=" * 78)
        texto = "\n".join(linhas)
        print(texto)
        return texto

    apto_reajuste = False

    for c in contratos:
        codigo = c.get("codigo_contrato", "N/D")
        cliente = c.get("cliente_nome", "N/D")
        p0 = float(c.get("preco_base_p0") or 0)
        p1 = float(c.get("preco_atual_p1") or 0)
        d_p0 = c.get("data_base_p0", "N/D")
        semana_fim = c.get("semana_anp_fim", "N/D")
        var_bruta = float(c.get("variacao_diesel_bruta_perc") or 0)
        peso = float(c.get("peso_diesel") or 0)
        impacto = float(c.get("impacto_ponderado_perc") or 0)
        gatilho_perc = float(c.get("percentual_gatilho") or 0)
        tipo_gatilho = c.get("tipo_gatilho", "PONDERADO")
        fator = float(c.get("fator_atualizacao_sugerido") or 1.0)
        status = c.get("status_gatilho", "MONITORAMENTO_NORMAL")

        linhas.append(f"\n▶ CONTRATO: {codigo} | CLIENTE: {cliente}")
        linhas.append(f"  * Preço Base (P0):       R$ {p0:,.4f}  (Data-Base: {d_p0})")
        linhas.append(f"  * Preço Apurado ANP (P1): R$ {p1:,.4f}  (Semana Corte: {semana_fim})")
        linhas.append(f"  * Variação do Combustível: {var_bruta:+.2f}%")
        linhas.append(f"  * Peso Contratual Diesel: {peso*100:.2f}%")
        linhas.append(f"  * Impacto Ponderado:     {impacto:+.2f}% (Gatilho: {gatilho_perc:.2f}% [{tipo_gatilho}])")
        linhas.append(f"  * Fator Sugerido:        {fator:.4f}")

        if status == "APTO_REAJUSTE":
            apto_reajuste = True
            linhas.append("  * SITUAÇÃO:               🔴 [GATILHO ATINGIDO - APTO PARA REAJUSTE]")
            linhas.append(f"    -> Reajuste de +{impacto:.2f}% pronto para homologação formal.")
        elif status == "REVISAO_PARA_BAIXO":
            linhas.append("  * SITUAÇÃO:               🔵 [DEFASAGEM NEGATIVA - REVISÃO PARA BAIXO]")
        else:
            linhas.append("  * SITUAÇÃO:               🟢 [MONITORAMENTO NORMAL - DENTRO DA TOLERÂNCIA]")

    linhas.append("\n" + "=" * 78)
    if apto_reajuste:
        linhas.append(" [ALERTA GESTOR] Há contratos com gatilho disparado! Gere a Memória de Cálculo.")
    else:
        linhas.append(" [INFO] Todos os contratos operando dentro dos limites acordados.")
    linhas.append("=" * 78)

    texto = "\n".join(linhas)
    print(texto)
    return texto


def gerar_github_summary(registros_novos: int, contratos: List[Dict[str, Any]]):
    """Emite resumo no GitHub Actions ($GITHUB_STEP_SUMMARY) se disponível."""
    summary_path = os.getenv("GITHUB_STEP_SUMMARY")
    if not summary_path:
        return

    try:
        with open(summary_path, "a", encoding="utf-8") as f:
            f.write("### ⛽ Robô Extrator ANP - Relatório de Execução\n\n")
            f.write(f"- **Data/Hora:** {datetime.now().strftime('%d/%m/%Y %H:%M:%S UTC')}\n")
            f.write(f"- **Registros Ingeridos/Atualizados:** {registros_novos}\n\n")
            
            if contratos:
                f.write("| Contrato | Cliente | P0 (Base) | P1 (ANP) | Variação Diesel | Impacto Tarifa | Fator | Status |\n")
                f.write("| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |\n")
                for c in contratos:
                    status_badge = "🔴 **APTO**" if c.get("status_gatilho") == "APTO_REAJUSTE" else "🟢 Normal"
                    f.write(
                        f"| {c.get('codigo_contrato')} "
                        f"| {c.get('cliente_nome')} "
                        f"| R$ {float(c.get('preco_base_p0') or 0):.4f} "
                        f"| R$ {float(c.get('preco_atual_p1') or 0):.4f} "
                        f"| {float(c.get('variacao_diesel_bruta_perc') or 0):+.2f}% "
                        f"| {float(c.get('impacto_ponderado_perc') or 0):+.2f}% "
                        f"| {c.get('fator_atualizacao_sugerido')} "
                        f"| {status_badge} |\n"
                    )
                f.write("\n")
    except Exception as e:
        logger.warning(f"Erro ao escrever GitHub Step Summary: {e}")


# =============================================================================
# 6. FLUXO PRINCIPAL (CLI)
# =============================================================================
def main():
    parser = argparse.ArgumentParser(
        description="Robô Extrator de Preços ANP & Monitoramento de Tarifas (Casagrande)"
    )
    parser.add_argument(
        "--mode",
        choices=["auto", "online", "file", "status"],
        default="auto",
        help="Modo de operação: 'auto' (tenta online com fallback), 'online' (força download), 'file' (usa arquivo local), 'status' (apenas consulta)"
    )
    parser.add_argument(
        "--file",
        type=str,
        default=None,
        help="Caminho para arquivo local de fallback (.xlsx ou .csv)"
    )
    parser.add_argument(
        "--url",
        type=str,
        default=DEFAULT_ANP_URL,
        help="URL customizada dos dados abertos da ANP"
    )
    parser.add_argument(
        "--estado",
        type=str,
        default=DEFAULT_ESTADO,
        help="Estado alvo (ex: 'MATO GROSSO DO SUL' ou 'MS')"
    )
    parser.add_argument(
        "--produto",
        type=str,
        default=DEFAULT_PRODUTO,
        help="Produto alvo (ex: 'OLEO DIESEL S10')"
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Apenas processa os dados sem gravar no banco de dados Supabase"
    )
    parser.add_argument(
        "--check-gatilho",
        action="store_true",
        default=True,
        help="Avalia e exibe o estado dos gatilhos contratuais após a ingestão"
    )
    parser.add_argument(
        "--output-json",
        type=str,
        default=None,
        help="Salva os registros processados em formato JSON em um arquivo"
    )

    args = parser.parse_args()

    print("=" * 78)
    print(" >>> ROBÔ EXTRATOR ANP - SISTEMA RETROATIVO AUTOMÁTICO (ETAPA 3) <<<")
    print(f" Modo: {args.mode.upper()} | Estado: {args.estado} | Produto: {args.produto}")
    print("=" * 78)

    client = SupabaseClient()
    registros = []

    # MODO 1: STATUS APENAS
    if args.mode == "status":
        print("[INFO] Consultando estado atual dos contratos e gatilhos no Supabase...")
        contratos = client.consultar_painel_gatilhos()
        exibir_relatorio_gatilhos(contratos)
        return

    # MODO 2: ARQUIVO ESPECIFICADO DIRETAMENTE
    if args.mode == "file":
        caminho = args.file
        if not caminho:
            # Procurar arquivo padrão na raiz do projeto
            padroes = list(Path.cwd().glob("*Diesel ANP*.xlsx")) + list(Path.cwd().glob("*.csv"))
            if padroes:
                caminho = str(padroes[0])
                logger.info(f"Nenhum arquivo especificado. Usando detectado: {caminho}")
            else:
                logger.error("Modo 'file' selecionado, mas nenhum arquivo foi informado via --file.")
                sys.exit(1)

        if str(caminho).lower().endswith(".xlsx"):
            registros = ANPDataParser.parse_excel_historico(caminho, args.estado, args.produto)
        else:
            registros = ANPDataParser.parse_microdados_csv(caminho, args.estado, args.produto, f"FILE_{Path(caminho).name}")

    # MODO 3: ONLINE OU AUTO
    elif args.mode in ("online", "auto"):
        url = args.url
        logger.info(f"Tentando download de dados oficiais da ANP em: {url}")
        sucesso_online = False

        try:
            headers = {"User-Agent": "Casagrande-ANP-Bot/1.0 (Automated Logistics Tariff Auditor)"}
            r = requests.get(url, headers=headers, timeout=30)
            if r.status_code == 200:
                logger.info(f"Download concluído com sucesso ({len(r.content)} bytes recebidos).")
                from io import BytesIO
                registros = ANPDataParser.parse_microdados_csv(
                    BytesIO(r.content),
                    target_estado=args.estado,
                    target_produto=args.produto,
                    fonte_url=url
                )
                sucesso_online = True
            else:
                logger.warning(f"Download online retornou status HTTP {r.status_code}.")
        except Exception as e:
            logger.warning(f"Não foi possível obter dados online da ANP: {e}")

        # Se falhou e está em modo 'auto', aciona fallback de arquivo local
        if not sucesso_online and args.mode == "auto":
            logger.info("Ativando mecanismo de contingência (fallback de arquivo local)...")
            arquivos_locais = list(Path.cwd().glob("*Histórico Diesel ANP*.xlsx"))
            if arquivos_locais:
                fallback_file = arquivos_locais[0]
                logger.info(f"Utilizando planilha oficial local: {fallback_file.name}")
                registros = ANPDataParser.parse_excel_historico(str(fallback_file), args.estado, args.produto)
            else:
                logger.error("Nenhuma planilha de contingência encontrada na pasta do projeto.")

    logger.info(f"Total de registros apurados para envio: {len(registros)}")

    # Opcional: Salvar em JSON
    if args.output_json and registros:
        try:
            with open(args.output_json, "w", encoding="utf-8") as f:
                json.dump(registros, f, indent=2, ensure_ascii=False)
            logger.info(f"Dados exportados para: {args.output_json}")
        except Exception as e:
            logger.error(f"Erro ao salvar JSON: {e}")

    # Gravação no Banco de Dados Supabase
    total_salvo = 0
    if args.dry_run:
        logger.info("[DRY-RUN] Modo de simulação ativado. Nenhuma alteração foi gravada no Supabase.")
        total_salvo = len(registros)
    else:
        if registros:
            logger.info("Iniciando gravação no Supabase...")
            total_salvo, erros = client.upsert_historico_anp(registros)
            if erros:
                logger.warning(f"Foram reportados {len(erros)} erros durante a gravação.")
            else:
                logger.info(f"SUCESSO: {total_salvo} registros gravados/atualizados no banco!")
        else:
            logger.warning("Nenhum registro para gravar no banco.")

    # Verificação do Painel de Gatilhos
    contratos = []
    if args.check_gatilho:
        contratos = client.consultar_painel_gatilhos()
        exibir_relatorio_gatilhos(contratos)

    # Emissão de Step Summary no GitHub Actions
    gerar_github_summary(total_salvo, contratos)

    print("\n[OK] Execução do Robô ANP concluída com êxito.")


if __name__ == "__main__":
    main()
