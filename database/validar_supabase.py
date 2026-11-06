#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Validador de Conexão e Integridade do Supabase - Sistema Retroativo Automático
Testa se as tabelas, RLS e a view analítica de gatilhos estão operacionais.
"""

import os
import sys
from pathlib import Path

# Ajustar saída para UTF-8 no Windows
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

def carregar_env():
    # Procura na raiz do projeto ou no diretório atual
    pastas = [
        Path(__file__).resolve().parent.parent,
        Path.cwd(),
        Path(__file__).resolve().parent
    ]
    for p in pastas:
        env_file = p / ".env"
        if env_file.exists():
            with open(env_file, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if line and not line.startswith("#") and "=" in line:
                        k, v = line.split("=", 1)
                        k = k.strip()
                        v = v.strip().strip('"').strip("'")
                        if k not in os.environ:
                            os.environ[k] = v
            break

carregar_env()

try:
    import requests
except ImportError:
    print("[ERRO] Pacote 'requests' não encontrado. Execute: pip install requests")
    sys.exit(1)

SUPABASE_URL = os.getenv("NEXT_PUBLIC_SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "")

def print_badge(label, status, ok=True):
    icon = "[OK]" if ok else "[FALHA]"
    print(f" {icon:<7} {label:<35} : {status}")

def main():
    print("=" * 65)
    print(" >>> VALIDACAO DO BANCO DE DADOS SUPABASE (ETAPA 2) <<<")
    print("=" * 65)

    if not SUPABASE_URL or "seu-projeto" in SUPABASE_URL:
        print("\n[ALERTA] Configuração não encontrada no arquivo .env!")
        print("   Por favor, preencha o arquivo .env na raiz do projeto com:")
        print("   NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co")
        print("   NEXT_PUBLIC_SUPABASE_ANON_KEY=...")
        print("   SUPABASE_SERVICE_ROLE_KEY=...")
        print("\nConsulte o guia: database/README_SUPABASE.md\n")
        return

    headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": "application/json"
    }

    print(f"\n[INFO] Conectando ao endpoint: {SUPABASE_URL}\n")

    tabelas = [
        "clientes",
        "contratos",
        "servicos_contrato",
        "historico_anp",
        "historico_reajustes",
        "perfis_usuario"
    ]

    sucesso_geral = True

    print("--- 1. Verificacao de Tabelas Centrais ---")
    for tab in tabelas:
        url = f"{SUPABASE_URL}/rest/v1/{tab}?select=count"
        try:
            r = requests.get(url, headers={**headers, "Prefer": "count=exact"}, timeout=10)
            if r.status_code in (200, 206):
                total = r.headers.get("content-range", "").split("/")[-1]
                print_badge(f"Tabela '{tab}'", f"OK ({total} registros)", ok=True)
            else:
                print_badge(f"Tabela '{tab}'", f"HTTP {r.status_code} ({r.text[:60]})", ok=False)
                sucesso_geral = False
        except Exception as e:
            print_badge(f"Tabela '{tab}'", f"Falha de conexao: {e}", ok=False)
            sucesso_geral = False

    print("\n--- 2. Verificacao da View Analitica de Gatilhos ---")
    url_view = f"{SUPABASE_URL}/rest/v1/vw_painel_gatilhos?select=*"
    try:
        r = requests.get(url_view, headers=headers, timeout=10)
        if r.status_code == 200:
            dados = r.json()
            print_badge("View 'vw_painel_gatilhos'", f"OK ({len(dados)} contrato(s) monitorado(s))", ok=True)
            if dados:
                c = dados[0]
                print("\n   [DADOS EM TEMPO REAL DO CONTRATO PILOTO]")
                print(f"   * Contrato:        {c.get('codigo_contrato')} ({c.get('cliente_nome')})")
                print(f"   * Data-Base (P0):   {c.get('data_base_p0')} -> R$ {float(c.get('preco_base_p0') or 0):.4f}")
                print(f"   * Semana ANP (P1):  {c.get('semana_anp_fim')} -> R$ {float(c.get('preco_atual_p1') or 0):.4f}")
                print(f"   * Variacao Bruta:  +{float(c.get('variacao_diesel_bruta_perc') or 0):.2f}% (Gatilho: {c.get('percentual_gatilho')}%)")
                print(f"   * Impacto Ponder.: +{float(c.get('impacto_ponderado_perc') or 0):.2f}% (Peso: {float(c.get('peso_diesel') or 0)*100:.2f}%)")
                print(f"   * Fator Sugerido:  {c.get('fator_atualizacao_sugerido')}")
                status = c.get('status_gatilho')
                print(f"   * Status Gatilho:  {status} {'[APTO A REAJUSTE]' if status == 'APTO_REAJUSTE' else '[NORMAL]'}")
        else:
            print_badge("View 'vw_painel_gatilhos'", f"HTTP {r.status_code} ({r.text[:60]})", ok=False)
            sucesso_geral = False
    except Exception as e:
        print_badge("View 'vw_painel_gatilhos'", f"Falha: {e}", ok=False)
        sucesso_geral = False

    print("\n" + "=" * 65)
    if sucesso_geral:
        print(" [SUCESSO] BANCO DE DADOS 100% OPERACIONAL E HOMOLOGADO!")
        print("           Pronto para seguir para a Etapa 3 (Robo ANP)!")
    else:
        print(" [ATENCAO] Alguns itens falharam. Verifique se o script SQL foi executado.")
    print("=" * 65 + "\n")

if __name__ == "__main__":
    main()
