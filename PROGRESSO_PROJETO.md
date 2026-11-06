# 📍 Estado e Progresso do Projeto: Retroativo Automático
**Cliente Piloto:** Eldorado Brasil Celulose | **Operador:** Casagrande Locações e Transportes  
**Última Atualização:** 05/11/2026  
**Stack Principal:** Supabase (PostgreSQL) + Next.js 15 / Tailwind CSS (ITDS) + Robô Oficial ANP (2026) + GitHub Actions Bi-semanal

---

## 1. Visão Geral do Status

| Métrica | Situação |
| :--- | :--- |
| **Etapa Atual** | **Refatoração Oficial ANP 2026 Concluída & Homologada** 🚀 |
| **Escopo de Dados** | **Exclusivo 2026 (Ano Atual)** — Expurgo total de dados legados de 2024 e 2025. 44 semanas oficiais consolidadas. |
| **Fonte Primária** | `https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/levantamento-de-precos-de-combustiveis-ultimas-semanas-pesquisadas` |
| **Sincronização Dupla** | 1) Botão **"Sincronizar ANP"** direto no Cockpit (API `/api/sync-anp`).<br>2) GitHub Actions automatizado toda **Segunda-feira e Sexta-feira** às 09:00 BRT / 08:00 MS. |
| **Supabase URL** | `https://fonhhdqzrxcudeplzqmp.supabase.co` |

---

## 2. Histórico de Etapas e Entregas

- [x] **Fase 0 a Fase 2: Concepção, PRD e Modelagem Matemática**
  - [x] Leitura de memórias de cálculo da Eldorado Celulose e contratos Casagrande.
  - [x] Formulação paramétrica estrita com precisão de 4 casas no fator e 2 nas tarifas.
  - [x] Modelagem SQL com RLS, views de gatilho em tempo real e procedures atômicas de homologação.

- [x] **Etapa 3 & Refatoração: Robô Extrator Oficial ANP (Versão 2.0)**
  - [x] **Fonte Oficial Corrigida:** Scraper direto no portal do Levantamento de Preços de Combustíveis (LPC) da ANP.
  - [x] **Expurgo Completo:** Excluídos todos os registros de 2024 e 2025 do banco e das telas.
  - [x] **Ingestão 2026:** 44 semanas oficiais de 2026 processadas da aba `ESTADOS` (MS / Diesel S-10).
  - [x] **Preço Atual Apurado:** R$ 7,36/L (33 postos pesquisados, semana de 25/10 a 31/10/2026).
  - [x] **GitHub Actions Bi-semanal:** Agendamento ajustado para **segunda e sexta-feira** (`0 12 * * 1,5`).
  - [x] **CLI Robô:** [`bot/extract_anp.py`](file:///c:/Users/Administrador/Documents/01%20-%20PROJETOS/Retroativo%20Autom%C3%A1tico/bot/extract_anp.py) com modos `latest`, `all-2026`, `status`, `file`.

- [x] **Etapa 4: Core Engine Paramétrica (Python & TypeScript)**
  - [x] Motores paralelos com conformidade absoluta em Python e TypeScript.
  - [x] Suíte de testes automatizados com 100% de aprovação.

- [x] **Etapa 5 & 6: Cockpit Web & Sincronização 1-Clique (Next.js 15)**
  - [x] **Endpoint Serverless:** `/api/sync-anp` no Next.js (lê a ANP, faz parse em buffer com `xlsx` e faz upsert no Supabase).
  - [x] **Botão no Cockpit:** Botão **"Sincronizar ANP"** no cabeçalho com feedback visual de progresso e toast.
  - [x] **Histórico 2026:** Tabela analítica e gráficos no app exibindo exclusivamente as 44 semanas oficiais de 2026.
  - [x] **Build de Produção:** Next.js 15 compilado com sucesso (`npm run build` 100% estático + rotas dinâmicas).
  - [x] **Testes End-to-End:** 6 testes integrados aprovados em [`test_e2e_homologacao.py`](file:///c:/Users/Administrador/Documents/01%20-%20PROJETOS/Retroativo%20Autom%C3%A1tico/test_e2e_homologacao.py).

- [x] **Etapa 7: Apuração Retroativa Dinâmica & Vinculação aos Gatilhos Oficiais ANP**
  - [x] **KM Inicial Zerado:** Valores de KM Prancha e Plataforma inicializados em 0 por padrão para preenchimento operacional, com seleção automática ao focar e placeholder `0`.
  - [x] **Vinculação aos Meses com Gatilho:** Motor analítico em [`lib/anpUtils.ts`](file:///c:/Users/Administrador/Documents/01%20-%20PROJETOS/Retroativo%20Autom%C3%A1tico/lib/anpUtils.ts) extrai dinamicamente as 8 competências em 2026 em que a variação do diesel superou o gatilho contratual (Março/2026 a Outubro/2026).
  - [x] **Ações Rápidas de Gestão:** Botões no painel para **Sincronizar Meses com Gatilho (8)** preservando inputs do usuário e **Zerar KM** para reinicialização rápida.
  - [x] **Badges e Banners Dinâmicos:** Identificação visual de `Gatilho ANP (+XX.X%)` por competência e unificação dos contadores e textos informativos do cockpit.
