# ⛽ Robô Extrator ANP & Monitoramento de Tarifas (Etapa 3)

**Sistema Retroativo Automático**  
**Cliente Piloto:** Eldorado Brasil Celulose | **Operador:** Cassiano Casagrande  
**Tecnologia:** Python 3.11+ | Pandas | Requests | PostgREST / Supabase | GitHub Actions

---

## 1. Visão Geral da Arquitetura

O **Robô Extrator ANP** é o componente responsável pela ingestão contínua, auditoria e inteligência de dados de combustível no sistema. Ele atua de ponta a ponta:

```
[ANP Dados Abertos (CSV)] ou [Planilha Oficial (.xlsx)]
                   │
                   ▼
       [bot/extract_anp.py]
                   │
       ┌───────────┴───────────┐
       ▼                       ▼
[Normalização & Hash]   [Agregação Semanal]
 (MS / Diesel S-10)     (Domingo a Sábado)
       │                       │
       └───────────┬───────────┘
                   ▼
  [Supabase REST API (UPSERT)]
   └─> public.historico_anp
                   │
                   ▼
  [View Analítica em Tempo Real]
   └─> public.vw_painel_gatilhos
                   │
                   ▼
  [Painel / GitHub Summary / Alerta]
```

---

## 2. Componentes Criados

| Arquivo | Função |
| :--- | :--- |
| [`bot/extract_anp.py`](file:///c:/Users/Administrador/Documents/01 - PROJETOS/Retroativo Automático/bot/extract_anp.py) | Script principal do robô: download ANP, parsers, UPSERT e exibição do painel. |
| [`bot/upload_handler.py`](file:///c:/Users/Administrador/Documents/01 - PROJETOS/Retroativo Automático/bot/upload_handler.py) | Módulo reutilizável para upload manual de planilhas (fallback via API ou CLI). |
| [`bot/test_extract_anp.py`](file:///c:/Users/Administrador/Documents/01 - PROJETOS/Retroativo Automático/bot/test_extract_anp.py) | Suíte com 9 testes unitários automatizados (regras, parsers e fallback). |
| [`.github/workflows/anp-bot.yml`](file:///c:/Users/Administrador/Documents/01 - PROJETOS/Retroativo Automático/.github/workflows/anp-bot.yml) | Automação semanal no GitHub Actions (cron toda segunda-feira + disparo manual). |
| [`bot/requirements.txt`](file:///c:/Users/Administrador/Documents/01 - PROJETOS/Retroativo Automático/bot/requirements.txt) | Lista de dependências Python. |

---

## 3. Comandos e Modos de Operação (CLI)

### A. Consultar apenas a situação dos contratos e gatilhos (sem extração)
```bash
python bot/extract_anp.py --mode status
```

### B. Executar extração online da ANP (com fallback automático)
```bash
python bot/extract_anp.py --mode auto
```

### C. Ingerir planilha oficial local (.xlsx ou .csv)
```bash
python bot/extract_anp.py --mode file --file "2026 05 06 Histórico Diesel ANP MS.xlsx"
```

### D. Simular processamento sem gravar no banco (`--dry-run`)
```bash
python bot/extract_anp.py --mode file --file "2026 05 06 Histórico Diesel ANP MS.xlsx" --dry-run
```

### E. Executar a suíte de testes unitários
```bash
python bot/test_extract_anp.py
```

---

## 4. GitHub Actions (Automação Semanal a Custo Zero)

O arquivo [`.github/workflows/anp-bot.yml`](file:///c:/Users/Administrador/Documents/01 - PROJETOS/Retroativo Automático/.github/workflows/anp-bot.yml) está configurado para:
* **Cron Semanal:** Dispara toda **segunda-feira às 12:00 UTC** (09:00 Horário de Brasília / 08:00 Horário do MS).
* **Workflow Dispatch:** Permite disparo manual com 1 clique pela aba *Actions* do GitHub, com seleção de modo e opções de simulação.
* **Resumo Executivo:** Emite tabela formatada no `$GITHUB_STEP_SUMMARY` com o status do gatilho de cada contrato.

### Segredos do GitHub (Secrets) Necessários:
* `NEXT_PUBLIC_SUPABASE_URL`
* `SUPABASE_SERVICE_ROLE_KEY`
* `ANP_DATA_SOURCE_URL` (opcional, padrão configurado no script)

---

## 5. Resiliência e Idempotência
1. **Constraint Única:** O banco de dados rejeita duplicações através da restrição `uk_semana_estado_produto` (`data_inicio_semana`, `estado`, `produto`).
2. **Hash SHA-256:** Cada semana processada gera um hash determinístico `hash_extracao` a partir de `estado|produto|inicio|fim|preco|postos`.
3. **Upsert Atômico:** O robô utiliza a diretiva HTTP PostgREST `Prefer: resolution=merge-duplicates` para atualizar os dados caso a semana já exista, sem gerar erros de chave duplicada.
