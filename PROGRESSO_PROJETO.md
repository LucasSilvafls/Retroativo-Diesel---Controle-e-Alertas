# 📍 Estado e Progresso do Projeto: Retroativo Automático
**Cliente Piloto:** Eldorado Brasil Celulose | **Operador:** Casagrande Locações e Transportes  
**Última Atualização:** 06/11/2026  
**Stack Principal:** Supabase (PostgreSQL) + Next.js 15 / Tailwind CSS (ITDS) + Robô Oficial ANP (2026) + Vercel Production + GitHub Actions Bi-semanal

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

- [x] **Etapa 8: Regra de Negócio de Vigência e Fases Contratuais (Início e Fim por Contrato/Cliente)**
  - [x] **Modelagem de Intervalo Contratual:** Parâmetros `startDate` (Início) e `endDate` (Término/Vigente) e `phaseName` vinculados a cada contrato.
  - [x] **Diferenciação por Fases (Caso Eldorado):** Configurada a divisão em **Fase 1 (Até 03/07/2026)** com tarifas R$ 8,62 / R$ 6,10 e **Fase 2 (A partir de 04/07/2026)** com tarifas repactuadas R$ 9,37 / R$ 6,63.
  - [x] **Filtro Estrito no Cockpit:** O painel, memórias, tabela de cálculo retroativo, badges e gráficos filtram e apresentam estritamente as competências e semanas dentro do intervalo de vigência da fase ativa, evitando mistura de dados de diferentes épocas do ano.
  - [x] **Painel de Parâmetros Aprimorado:** Inputs nativos de data (`<input type="date">`), toggle para contratos vigentes, alternador de fases por cliente e botão de criação de novas fases/ciclos diretamente na interface.
  - [x] **Persistência e Isolamento:** Cada fase possui identificador e armazenamento isolado de quilometragens e simulações no `localStorage`.

- [x] **Etapa 9: Deploy em Produção na Vercel Homologado**
  - [x] **Build de Produção:** Next.js 15 compilado com sucesso com Vercel CLI (`npx vercel build --prod`).
  - [x] **Deploy de Produção:** Publicação atômica concluída com sucesso (`npx vercel deploy --prebuilt --prod`).
  - [x] **URL de Produção Oficial:** [https://retroativo-automatico.vercel.app](https://retroativo-automatico.vercel.app) (Status `200 OK`, cache HIT edge São Paulo `gru1`).
  - [x] **Validação HTTP:** Resposta HTTP 200 confirmada via verificação automatizada.

- [x] **Etapa 10: Refatoração da Exportação Excel Oficial ANP (Botão "Exportar Excel")**
  - [x] **Aba Única Oficial:** Removidas as abas `Memória de Cálculo`, `Matriz Sensibilidade` e `Apuração Retroativo`; mantida exclusivamente a aba `Histórico Planilha ANP`.
  - [x] **Escopo e Filtro 2026:** Consolidado geral de todo o ano de 2026 (01/01/2026 até a data mais recente) exclusivamente para combustível Diesel (Diesel S-10).
  - [x] **Dupla Granularidade Geográfica:** Contempla na mesma planilha tanto o agregado estadual (**Mato Grosso do Sul - MS**) quanto o recorte municipal (**Três Lagoas - MS**).
  - [x] **Schema Padrão LPC da ANP:** Mapeadas fielmente as 14 colunas oficiais da ANP (Data Inicial, Data Final, Região, Estado, Município, Produto, Número de Postos Pesquisados, Unidade de Medida, Preço Médio Revenda, Desvio Padrão, Preço Mínimo, Preço Máximo, Margem Média, Coef de Variação).
  - [x] **Formatação Numérica Nativa:** Colunas de preço e estatísticas gravadas com tipo numérico (`float`/`decimal`), sem armazenamento como texto, com formatação monetária e casas decimais nativas no Excel.
  - [x] **Serviço & Backend:** Módulo de serviço em [`lib/excelExport.ts`](file:///c:/Users/Administrador/Documents/01%20-%20PROJETOS/Retroativo%20Autom%C3%A1tico/lib/excelExport.ts) e rota serverless de fallback em [`app/api/export-anp/route.ts`](file:///c:/Users/Administrador/Documents/01%20-%20PROJETOS/Retroativo%20Autom%C3%A1tico/app/api/export-anp/route.ts) integrados ao Supabase.

- [x] **Etapa 11: Extensão da Exportação XLSX Multi-Abas no Fluxo "Exportar Excel"**
  - [x] **Aba 1: "Histórico e Variações":**
    - Duas tabelas lado a lado com segmentação geográfica: Estado de Mato Grosso do Sul (MS) e Município de Três Lagoas (MS).
    - Schema unificado de 6 colunas: `Mês / Competência`, `Preço Diesel S-10 Médio (R$/L)`, `Mínimo (R$/L)`, `Máximo (R$/L)`, `Preço Base Contrato P0 (R$/L)` e `Variação ΔD (%)`.
    - Formatação numérica direta nas células: Moeda `"R$ "#,##0.000` e Percentual `0.00%` com tipo `float` nativo.
    - 4 Gráficos Nativos embutidos (Excel `LineChart` via `openpyxl`): Evolução de Preço (MS), Evolução de Preço (Três Lagoas), Variação Percentual ΔD (MS) e Variação Percentual ΔD (Três Lagoas).
    - Posicionamento alinhado abaixo das tabelas (linhas 19 e 35), com espaçamento sem sobrepor células de dados.
  - [x] **Aba 2: "Base ANP 2026":**
    - Reutilização da estrutura e pipeline da "Tabela Analítica" (12 colunas, metadados executivos e ordenação por competência).
    - Escopo completo de todas as competências consolidadas de 2026 (`2026-01` a `2026-10` / `2026-12`).
    - Tipagem numérica estrita formatada como moeda e percentual diretamente nas células.
  - [x] **Aba 3: "Histórico Planilha ANP":**
    - Preservação da série histórica oficial de 44 semanas no schema LPC de 14 colunas.
  - [x] **Arquitetura e Resiliência:**
    - Motor nativo em Python (`engine/export_excel_openpyxl.py`) gerando OpenXML puro sem alertas de reparo ou corrupção.
    - Endpoints Serverless em Next.js (`app/api/export-excel/route.ts` e `app/api/export-anp/route.ts`).
    - Fallback client-side inteligente em `lib/excelExport.ts` garantindo download ininterrupto em qualquer ambiente.

- [x] **Etapa 12: Suporte Dual Geográfico ANP (Estado de MS vs Município de Três Lagoas)**
  - [x] **Modelagem & Tipos:** Introduzido `AnpScope = 'MS' | 'TRES_LAGOAS'`, campo `scope` em `AnpPriceRecord` e `defaultAnpScope` em `ContractConfig`.
  - [x] **Datasets Oficiais:** Séries completas de 44 semanas de 2026 para Estado de MS e Município de Três Lagoas em [`lib/anpHistoryData.ts`](file:///c:/Users/Administrador/Documents/01%20-%20PROJETOS/Retroativo%20Autom%C3%A1tico/lib/anpHistoryData.ts).
  - [x] **Robô & Sincronização Dupla:** [`app/api/sync-anp/route.ts`](file:///c:/Users/Administrador/Documents/01%20-%20PROJETOS/Retroativo%20Autom%C3%A1tico/app/api/sync-anp/route.ts) e [`bot/extract_anp.py`](file:///c:/Users/Administrador/Documents/01%20-%20PROJETOS/Retroativo%20Autom%C3%A1tico/bot/extract_anp.py) atualizados para ler simultaneamente as abas `ESTADOS` e `MUNICIPIOS` (Três Lagoas) no portal ANP.
  - [x] **Seletor de Praça (UI):** Componente [`components/AnpScopeSwitcher.tsx`](file:///c:/Users/Administrador/Documents/01%20-%20PROJETOS/Retroativo%20Autom%C3%A1tico/components/AnpScopeSwitcher.tsx) integrado ao Header, ContractBanner e abas com alternância instantânea de 1 clique.
  - [x] **Consumo Integral:** P1 oficial, slider de simulação, cálculos tarifários, meses de gatilho, calculadora retroativa e gráficos consomem reativamente a praça selecionada com persistência no `localStorage`.
  - [x] **Build & Testes:** Compilação de produção com 100% de sucesso e suíte completa de testes aprovada.

- [x] **Etapa 13: Auditoria Geral, Correção de Consistência Matemática e Reatividade dos Gráficos/Painéis**
  - [x] **Autocura e Sanitização da Base ANP (`lib/storage.ts` & `lib/anpHistoryData.ts`):**
    - Corrigido o bug de encolhimento de dados onde apenas registros sincronizados possuíam escopo explícito.
    - Exportado `ALL_INITIAL_ANP_HISTORY` contendo 88 registros canônicos (44 semanas de MS + 44 semanas de Três Lagoas).
    - Implementada rotina `sanitizeStoredAnpData` que auto-recupera históricos corrompidos ou incompletos no `localStorage`.
    - Função `getAnpHistoryByScope` reformulada com fallback resiliente para nunca descartar registros válidos.
  - [x] **Consistência Contratual e Eliminação de Sobreposição Tarifária (`lib/contractsData.ts`):**
    - Definido `ct-eldorado` canônico no topo da lista com Preço Base P0 de R$ 5,96/L, cobrindo o ano de 2026 integralmente e tarifas base de Prancha R$ 8,62 e Plataforma R$ 6,10.
    - Ajustado `ct-eldorado-fase2` como fase pós-repactuação com P0 de R$ 7,26/L e tarifas vigentes R$ 9,37 e R$ 6,63, eliminando o erro de dupla incidência de reajuste (que gerava R$ 10,19 e R$ 7,21 indevidamente).
    - Ajustados os literais de status (`'Homologado'`, `'Encerrado / Fase Concluída'`) em estrita conformidade com a tipagem TypeScript.
  - [x] **Reatividade Dinâmica e Conexão do Simulador ao Gráfico (`components/AnpChart.tsx`):**
    - Conectadas as props `currentSimulatorP1`, `activeScenario`, `officialP1` e `anpScope`.
    - Adicionadas linhas de referência dinâmica em tempo real (SVG) nos modos de Variação (`ΔD %`) e Preço (`R$/L`).
    - Adicionado badge de status do simulador em tempo real e seletor de visualização sincronizado.
    - Corrigida a seleção de semanas entre prefixos `anp-` e `anp-tl-`, e o card de inspeção ajustado para exibir a última semana consolidada por padrão.
  - [x] **Consistência nos Painéis e Cockpit (`components/ContractBanner.tsx`, `Header.tsx`, `KpiGrid.tsx`, `SensitivityMatrix.tsx`, `CalculationMemory.tsx`):**
    - Eliminada discrepância no banner onde o preço P1 permanecia fixo enquanto a variação mudava com o slider.
    - Adicionado indicador visual de modo simulação versus oficial no banner de contrato.
    - Dinamizado o limiar contratual (`triggerThreshold`) em todos os cards e matrizes de sensibilidade.
    - `Header.tsx` exibe o preço exato da praça ativa via prop `currentScopePrice`.
  - [x] **Validação & Testes Automatizados:**
    - Testes E2E de homologação aprovados com 100% de sucesso (`test_e2e_homologacao.py` - 6/6 testes).
    - Validação de extensão Excel aprovada com 100% de sucesso (`test_excel_extension.py` - 6/6 estágios).
    - Compilação estática e rotas de produção Next.js 15 aprovadas sem erros (`npm run build`).
  - [x] **Deploy de Produção Homologado na Vercel:**
    - Deploy atômico publicado com sucesso via Vercel CLI (`dpl_4j5PMz2WvhKSbNScicUZfGh4iko5`).
    - Alias principal de produção atualizado e ativo: [https://retroativo-automatico.vercel.app](https://retroativo-automatico.vercel.app) (`200 OK`).
    - Rotas de API e geração de planilhas verificadas e operacionais.
