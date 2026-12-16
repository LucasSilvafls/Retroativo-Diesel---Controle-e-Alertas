# 🚛 Industrial Telemetry Design System (ITDS)
### Casagrande Locações e Transportes • Unidade Operacional CSG
**Versão:** 2.0 • **Arquitetura:** CCO Obsidian Dark & Executive Clean Light • **Stack Alvo:** Web / Next.js / Tailwind CSS / Stitch

---

## 1. Visão Geral & Filosofia de Design

O **Industrial Telemetry Design System (ITDS)** foi extraído por engenharia reversa do ecossistema do **Painel de Controle de Velocidade e Telemetria da Frota da Casagrande Locações e Transportes**.

### Princípios Fundamentais:
1. **Data-First & High-Density:** O design prioriza a legibilidade de dados numéricos críticos (telemetria de tacógrafo, velocidade em km/h, deltas, coordenadas GPS e cronometragem contínua).
2. **Dual-Surface Architecture (Obsidian CCO & Executive Clean):**
   - **Modo Escuro (Dark Obsidian):** Otimizado para salas de monitoramento CCO (Centro de Controle Operacional), reduzindo a fadiga visual através de pretos profundos e grafites azulados (`#0a0d12` a `#131923`).
   - **Modo Claro (Executive Clean):** Otimizado para geração de dossiês executivos, relatórios de conformidade e auditorias impressas (`#f8fafc` a `#ffffff`).
3. **Tipografia Híbrida Especializada:** Fontes humanistas contemporâneas para interface e navegação com números estritamente tabulares em monospace para telemetria.
4. **Semântica Industrial de Risco:** Cores de status rigorosamente calibradas para indicar conformidade operacional, advertência e infração crítica com perigo de tombamento/capotamento.

---

## 2. Design Tokens (Fundamentos)

### 2.1 Paleta de Cores & Superfícies

#### A. Identidade da Marca (Casagrande Green)
| Nome Semântico do Token | Hex / Valor | Função & Aplicação |
| :--- | :--- | :--- |
| `brand-accent-primary` | `#16a34a` (Light) / `#22c55e` (Dark) | Botões primários de ação, badges de conformidade, destaques ativos. |
| `brand-accent-glow` | `#34b344` / `#2ca03a` | Estados interativos de hover e brilho de foco (shadow glow). |
| `brand-surface-subtle` | `#f0fdf4` (Light) / `rgba(34, 197, 94, 0.12)` (Dark) | Fundos de cards de veículos aptos, chips de sucesso, linhas destacadas. |
| `brand-border-subtle` | `#bbf7d0` (Light) / `rgba(34, 197, 94, 0.28)` (Dark) | Bordas de cards aptos, anéis de foco e badges de bônus. |

#### B. Arquitetura de Superfícies & Backgrounds
| Nome do Token | Dark (CCO Obsidian) | Light (Executive Clean) | Aplicação de Uso |
| :--- | :--- | :--- | :--- |
| `bg-page` | `#0a0d12` / `#0c1017` | `#f8fafc` | Fundo principal da aplicação (viewport). |
| `bg-header` | `#0e131b` / `#0c1017` (95% blur) | `#ffffff` (95% blur) | Barra superior fixa (TopHeader). |
| `bg-card` | `#121824` / `#131923` | `#ffffff` | Cards de KPI, painéis analíticos, contêineres de gráficos. |
| `bg-surface` | `#172030` / `#1c2432` | `#f1f5f9` | Subpainéis aninhados, cabeçalho de modais, inputs desabilitados. |
| `bg-hover` | `#1d293d` / `#283548` | `#e2e8f0` | Linhas de tabelas ao passar o mouse, botões secundários ativos. |

#### C. Linhas e Bordas de Precisão (Hairline Engineering)
| Nome do Token | Dark Mode | Light Mode | Aplicação de Uso |
| :--- | :--- | :--- | :--- |
| `border-hairline` | `rgba(255, 255, 255, 0.08)` / `#283548` | `rgba(15, 23, 42, 0.08)` / `#e2e8f0` | Separadores sutis, bordas de tabelas e contornos de cards. |
| `border-main` | `rgba(255, 255, 255, 0.16)` / `#262b34` | `#cbd5e1` | Bordas de inputs, selects, botões e cartões selecionados. |
| `border-focus` | `#22c55e` / `#34b344` | `#16a34a` | Anel de foco acessível (focus-visible). |

#### D. Hierarquia Tipográfica & Contraste
| Nome do Token | Dark Mode | Light Mode | Aplicação de Uso |
| :--- | :--- | :--- | :--- |
| `text-main` | `#f8fafc` / `#f1f5f9` | `#0f172a` | Títulos, nomes de condutores, placas e valores primários. |
| `text-sub` | `#cbd5e1` / `#dde3ed` | `#334155` / `#475569` | Rótulos de dados, cabeçalhos de seções, textos de apoio. |
| `text-muted` | `#8191a6` / `#94a3b8` | `#64748b` | Timestamps, unidades de medida (km/h), subtítulos auxiliares. |

#### E. Semântica Operacional & Severidade (Risco & Status)
| Semântica / Gravidade | Dark Hex | Light Hex | Fundo Translúcido | Borda Translúcida | Critério de Domínio |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Danger (Crítico)** | `#f87171` / `#ef4444` | `#dc2626` | `rgba(239, 68, 68, 0.14)` | `rgba(239, 68, 68, 0.30)` | Delta > 30 km/h, Inapto na premiação, rodovia com alta gravidade. |
| **Warning (Atenção)** | `#fbbf24` / `#f59e0b` | `#d97706` / `#b45309` | `rgba(245, 158, 11, 0.14)` | `rgba(245, 158, 11, 0.30)` | Delta 11 a 30 km/h, sem motorista identificado (iButton ausente). |
| **Success (Conforme)**| `#4ade80` / `#22c55e` | `#16a34a` | `rgba(34, 197, 94, 0.12)` | `rgba(34, 197, 94, 0.28)` | Delta ≤ 10 km/h, condutor 100% apto (teto ≤ 80 km/h), API online. |
| **Info / Rodovia** | `#38bdf8` / `#60a5fa` | `#0284c7` / `#1d4ed8` | `rgba(59, 130, 246, 0.12)` | `rgba(59, 130, 246, 0.28)` | Filtros de trecho rodoviário, categorias de veículos, tags de telemetria. |

---

### 2.2 Tipografia

```css
/* Família Primária (Interface & Navegação) */
--font-sans: 'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;

/* Família Numérica & Telemetria (Tabular Data) */
--font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;
font-feature-settings: "tnum" 1, "zero" 1;
```

#### Escala Tipográfica Padronizada:
| Token Semântico | Tamanho (px / rem) | Peso (Weight) | Altura da Linha | Espaçamento (Tracking) | Uso Obrigatório |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `display-metric` | 24px - 30px (1.5 - 1.875rem) | 700 (Bold) | 1.1 | `-0.03em` | Valor principal de KPI em `JetBrains Mono`. |
| `display-metric-lg` | 32px (2rem) | 800 (Extrabold) | 1.05 | `-0.035em` | Destaque máximo de velocidade ou totais da frota. |
| `headline-lg` | 20px (1.25rem) | 700 (Bold) | 1.25 | `-0.02em` | Título da tela principal (`h1`). |
| `headline-md` | 15px - 16px (0.9375 - 1rem) | 700 (Bold) | 1.3 | `-0.01em` | Título de modais e títulos de tabelas principais. |
| `title-section` | 13px - 14px (0.8125 - 0.875rem) | 700 (Bold) | 1.35 | `+0.04em` (Uppercase) | Cabeçalho de cartões analíticos e seções. |
| `body-base` | 13px (0.8125rem) | 500 (Medium) | 1.45 | `normal` | Textos de células de tabelas, relatórios e filtros. |
| `body-sm` | 12px (0.75rem) | 400 (Regular) | 1.4 | `normal` | Legendas de gráficos, descrições secundárias. |
| `label-caps` | 10px (0.625rem) | 700 (Bold) | 1.2 | `+0.06em` (Uppercase) | Cabeçalho de tabelas (`th`), rótulos de KPI e subtítulos. |
| `badge-micro` | 9px - 10px (0.5625 - 0.625rem)| 700 (Bold) | 1.1 | `+0.05em` (Uppercase) | Badges de status (Apto, Inapto, Crítico) em `JetBrains Mono`. |

---

### 2.3 Espaçamento, Grid e Breakpoints

- **Escala Modular (Base 4px):**
  - `space-1`: 4px (`0.25rem`)
  - `space-2`: 8px (`0.5rem`)
  - `space-3`: 12px (`0.75rem`)
  - `space-4`: 16px (`1rem`)
  - `space-5`: 20px (`1.25rem`)
  - `space-6`: 24px (`1.5rem`)
  - `space-8`: 32px (`2rem`)
- **Largura Máxima do Container (`.container-app`):** `1680px` com alinhamento centralizado.
- **Paddings Laterais do Container:**
  - Mobile (< 640px): `16px` (`1rem`)
  - Tablet (≥ 640px): `20px` (`1.25rem`)
  - Desktop (≥ 1024px): `28px` (`1.75rem`)
- **Breakpoints Responsivos:**
  - `sm`: 640px (Telefones em modo paisagem / Telas compactas)
  - `md`: 768px (Tablets verticais)
  - `lg`: 1024px (Laptops compactos / Tablets horizontais)
  - `xl`: 1280px (Monitores de mesa padrão)
  - `2xl`: 1536px (Monitores Widescreen / Telas CCO)
- **Altura dos Elementos de Toque:** Mínimo de `44px` (`.touch-target`) em dispositivos com ponteiro touch (`pointer: coarse`).

---

### 2.4 Bordas e Elevação

- **Raios de Curvatura (`border-radius`):**
  - `rounded-xs` (4px): Badges de gravidade, micro tags e chips de coluna.
  - `rounded-sm` (6px): Inputs, selects, botões de ação e tabs.
  - `rounded-md` (8px): Cards de KPI, painéis analíticos e contêineres de gráficos.
  - `rounded-lg` (12px): Modais, cartões de destaque e gavetas retráteis.
  - `rounded-full` (9999px): Indicadores de status ao vivo (`pulse-live`) e avatares de motoristas.
- **Elevações e Sombras:**
  - `elevation-low`: `0 1px 2px 0 rgba(0, 0, 0, 0.05)` (Cards e painéis).
  - `elevation-medium`: `0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1)` (Dropdowns e popovers).
  - `elevation-modal`: `0 20px 25px -5px rgba(0, 0, 0, 0.35), 0 8px 10px -6px rgba(0, 0, 0, 0.35)` (Modais e dossiês).
  - `glow-green`: `0 0 12px rgba(44, 160, 58, 0.35)` (Botões primários Casagrande e itens ativos).
  - `glow-danger`: `0 0 10px rgba(239, 68, 68, 0.30)` (Eventos gravíssimos > 30 km/h).

---

## 3. Inventário de Componentes Atômicos

### 3.1 `TopHeader` (Barra Superior de Governança)
- **Finalidade:** Fixada no topo da tela (z-index: 40) para exibir o branding corporativo, ticker de telemetria em tempo real, status da conexão e controle de perfil de usuário.
- **Elementos Estruturais:**
  - Logotipo Casagrande (alternância automática Dark/Light).
  - Subtítulo da Unidade Operacional CSG.
  - Readout Chips de telemetria: Período selecionado, Frota Ativa e Percentual de Excessos.
  - Indicador de status da API com animação `pulse-live` (verde = online, vermelho = desconectado).
  - Botão de alternância de Tema Claro/Escuro (`sun` / `moon`).
  - Dropdown/Avatar do Usuário com perfil de acesso (ADMIN ou OPERADOR CCO).

### 3.2 `Sidebar` & `NavigationTab` (Navegação Principal)
- **Finalidade:** Permite alternar entre as 6 telas especializadas de telemetria.
- **Variações:**
  - **Desktop Sidebar:** Modo expandido (270px) com labels completos e modo ícone retrátil (68px).
  - **Horizontal Tabs:** Barra horizontal deslizante com scroll invisível (`.no-scrollbar`).
  - **Mobile Off-Canvas:** Gaveta retrátil ativada por botão hambúrguer.
- **Itens de Navegação:**
  1. *Resumo Geral & Horários* (Ícone: BarChart3 / Gauge)
  2. *Rankings Frota & Condutores* (Ícone: Trophy)
  3. *Ocorrências Graves & Rodovias* (Ícone: AlertTriangle)
  4. *Premiação Motorista x Caminhão* (Ícone: Award)
  5. *Auditoria sem Identificação* (Ícone: FileSearch)
  6. *Painel Admin & Parâmetros* (Ícone: SlidersHorizontal / ShieldCheck - restrito a Admin)
- **Estados:** Default, Hover (`bg-surface`), Active (`bg-surface`, borda verde Casagrande e texto de alto contraste).

### 3.3 `OperationalFilterBar` (Filtros em Cascata)
- **Finalidade:** Barra unificada com 6 filtros operacionais reativos que recalculam instantaneamente todos os KPIs e tabelas.
- **Filtros Estruturados:**
  1. *Competência / Ciclo:* Ex: Outubro/2026, Setembro/2026.
  2. *Período / Recorte:* Todos, Últimos 7 dias, Últimos 15 dias, Primeiros 15 dias.
  3. *Dia Específico:* Dropdown populado dinamicamente com base nas datas disponíveis.
  4. *Categoria do Veículo:* CAVALO, LEVE, CAÇAMBA, ÔNIBUS, MUNK, PIPA, COMBOIO.
  5. *Tipo de Excesso:* Teto de 90 km/h vs Limite da Placa de Rodovia.
  6. *Placa do Veículo:* Filtrada dinamicamente pela categoria selecionada.
  7. *Identificação do Condutor:* Todos, Com Identificação (iButton) ou Não Identificado.
- **Ações Rápidas:** Botão de Limpar Filtros (`RotateCcw`), Busca textual global e recolhimento sanfona.

### 3.4 `KpiCard` (Cartão Industrial de Telemetria)
- **Finalidade:** Exibir métricas condensadas com leitura hierárquica e rápida.
- **Dimensões e Layout:**
  - Altura mínima: `108px`.
  - Cabeçalho: Rótulo em uppercase (`10px`, `JetBrains Mono` / `Plus Jakarta Sans`) + ícone de gravidade em badge.
  - Centro: Valor numérico gigante (`24px - 28px`, `font-mono`, `font-bold`) + unidade.
  - Rodapé: Barra divisória hairline + contexto de referência (ex: "% do ciclo", "Veículo RWG3A16", "Nível Crítico").
- **Variações:**
  - `Default / Neutral` (Total de excessos, frota).
  - `Danger` (Maior velocidade, ocorrências graves > 30 km/h).
  - `Warning` (Média de excesso, viagens sem motorista).
  - `Success` (Motoristas aptos, conformidade no teto de 80 km/h).

### 3.5 `IndustrialTable` (Tabela Analítica de Alta Densidade)
- **Finalidade:** Renderização de grandes volumes de dados de telemetria sem perda de performance.
- **Padrões Visuais:**
  - Cabeçalho (`thead`): Fundo `bg-surface`, texto uppercase `10px`, `font-bold`, ordenação clicável com ícones de seta.
  - Células (`tbody td`): Padding compacto (`0.65rem 0.85rem`), texto em `12px - 13px`, dados numéricos e placas estritamente em `JetBrains Mono`.
  - Hover: Efeito de destaque instantâneo na linha (`bg-hover`).
  - Responsividade: Contêiner com `.touch-scroll-x` e barra de rolagem customizada e elegante (`.scrollbar-visible`).
  - Ações por linha: Botão de lupa/dossiê para abrir modal detalhado de ocorrência ou motorista.

### 3.6 `RiskBadge` & `StatusPill` (Badges de Estado)
- **Finalidade:** Indicação rápida de gravidade, conformidade e categoria.
- **Variações:**
  - `.risk-badge-high`: Vermelho translúcido, texto `#ef4444`, borda `#ef4444/30`. Usado para: Gravíssima (> 30 km/h) e Inapto.
  - `.risk-badge-med`: Âmbar translúcido, texto `#f59e0b`, borda `#f59e0b/30`. Usado para: Grave (11-30 km/h) e Sem iButton.
  - `.risk-badge-low`: Verde translúcido, texto `#22c55e`, borda `#22c55e/30`. Usado para: Leve (≤ 10 km/h) e 🏆 Apto.
  - `.header-chip`: Cinza escuro, ícone pequeno e texto mono.

### 3.7 `Button` (Botões de Ação)
- **Variantes:**
  - `Primary Green (`.btn-primary-green`):` Fundo verde `#16a34a` / `#2ca03a`, texto branco puro, leve glow. Usado para "Exportar Relatório", "Salvar Parâmetros", "Confirmar".
  - `Industrial / Secondary (`.btn-industrial`):` Fundo `bg-surface`, borda hairline, texto `text-sub`, hover em `bg-hover`. Usado para filtros, paginação e ações neutras.
  - `Ghost / Icon Button:` Sem borda em repouso, fundo translúcido no hover. Usado para fechar modais e recarregar dados.
  - `Danger Button:` Fundo vermelho translúcido ou sólido para exclusão ou revogação de dados.

### 3.8 `ModalDossie` (Modais e Painéis Flutuantes)
- **Finalidade:** Inspeção completa de um evento de excesso, dossiê do condutor para premiação ou importação de planilhas.
- **Estrutura:**
  - Backdrop escuro com desfoque (`bg-black/75 backdrop-blur-sm`).
  - Cabeçalho com identificador do dossiê, badge de severidade e botão de fechar.
  - Corpo em grid modular: Cartão do Veículo/Motorista, Velocidades & Limites, Tempo e Duração, Localização GPS (WGS84) com link direto para o Google Maps.
  - Rodapé com ações de fechamento e auditoria.

---

## 4. Inconsistências e Débito Visual Identificados

Durante a análise comparativa entre as versões (HTML clássico vs React Next.js), foram identificadas as seguintes discrepâncias:

| Item Inconsistente | Ocorrências Encontradas | Impacto Visual | Padronização Recomendada |
| :--- | :--- | :--- | :--- |
| **Variações de Verde (Brand)** | `#16a34a`, `#22c55e`, `#34b344`, `#2ca03a`, `#238430` | Pequena divergência de tom entre botões e badges em diferentes telas. | Consolidar em **`#16a34a`** (Light Primário), **`#22c55e`** (Dark Primário) e **`#2ca03a`** para botões com sombra luminosa. |
| **Superfícies Dark Fragmentadas** | `#0a0d12`, `#0c1017`, `#090d14`, `#121824`, `#131923`, `#16191e`, `#14171c` | Excesso de classes Tailwind arbitrárias (`bg-[#...]`) no código React. | Unificar na escala canônica: `bg-page: #0c1017`, `bg-card: #131923`, `bg-surface: #1c2432`. |
| **Família Tipográfica Primária** | `Plus Jakarta Sans` no HTML vs `Inter` no Next.js | Mudança sutil de caracteres em títulos e botões. | Adotar **`Plus Jakarta Sans`** como padrão da identidade ou fallback transparente com `Inter`. |
| **Pacote de Ícones Misto** | Lucide Icons, Material Symbols Outlined e Tabler Icons | Diferenças visuais de espessura de traço e alinhamento vertical. | Padronizar em **Lucide Icons** com espessura uniforme `strokeWidth={1.75}` ou Material Symbols Outlined tamanho 18px. |
| **Bordas Escuras Arbitrárias** | `#283548`, `#262b34`, `#262b35`, `#2d333b`, `rgba(255,255,255,0.08)` | Bordas com contrastes ligeiramente diferentes em componentes adjacentes. | Consolidar no token canônico: `border-hairline: #283548` (Dark) e `#e2e8f0` (Light). |

---

## 5. Especificação para Implementação de Novas Telas

Ao projetar ou estender qualquer interface com este Design System:
1. **Sempre aplicar tipografia mono em:** Placas de veículos (`ABC1D23`), velocidades (`km/h`), percentuais (`%`), datas (`DD/MM/AAAA`), durações (`00:00:00`) e coordenadas de GPS.
2. **Respeitar o teto de 80 km/h dos caminhões:** Qualquer métrica ou condutor acima de 80 km/h em veículos pesados deve receber badge semântico `risk-badge-high` ou texto em `metric-danger`.
3. **Manter compatibilidade dual-mode:** Nenhuma cor pode ser fixada sem a contrapartida clara para o tema executivo light.
4. **Respeitar espaçamento de dados densos:** As tabelas e cards não devem conter espaçamentos excessivos que obriguem o operador CCO a rolar telas desnecessariamente.

---
*Documento compilado a partir da engenharia reversa do projeto Dashboard Velocidades CSG.*
