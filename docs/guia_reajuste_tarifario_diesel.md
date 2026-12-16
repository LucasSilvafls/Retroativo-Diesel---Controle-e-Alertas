# Guia de Contextualização: Reajuste Tarifário por Variação do Diesel

**Contratante:** Eldorado Brasil Celulose  
**Transportadora:** Cassiano Casagrande  
**Objeto:** Mecânica de repactuação de tarifas de frete florestal (Prancha e Plataforma) via acompanhamento do Óleo Diesel S-10 (ANP - MS).

---

## 1. Visão Geral do Processo

Nos contratos de transporte e logística florestal, a tarifa de frete por quilômetro ($R\$/km$) não é reajustada de forma discricionária e nem repassa integralmente a flutuação do combustível. Utiliza-se um **modelo de reajuste paramétrico**, fundamentado em duas ferramentas integradas:

1. **Planilha de Monitoramento e Inteligência de Mercado (`Histórico Diesel ANP MS`):** Acompanha continuamente as séries históricas de preços oficiais da ANP e apura a variação mês a mês para verificar o disparo do gatilho contratual.
2. **Planilha de Repactuação Formal (`Memória Cálculo Atualização Preços - Eldorado`):** Instrumento executivo enviado ao cliente para calcular o novo valor tarifário a partir do peso do diesel na planilha de custos da operação.

---

## 2. Planilha 1: Memória de Cálculo (`Memória Cálculo Atualização Preços`)

### 2.1. Função do Arquivo
É o documento formal de cobrança/repactuação apresentado à contratante. Não possui lógica de alerta nem base de dados histórica; seu objetivo é estritamente **calcular e documentar o novo fator de reajuste a vigorar**.

### 2.2. Parâmetros e Variáveis Principais
* **Data-Base Anterior ($P_0$):** 30/06/2025 $\rightarrow$ $R\$\ 5,96$ (Preço médio do Diesel S-10 no MS).
* **Preço Apurado / Repactuado ($P_1$):** Semana de 21 a 28/03/2026 $\rightarrow$ $R\$\ 7,26$.
* **Vigência das Novas Tarifas:** A partir de 01/04/2026.
* **Peso do Diesel no Custo Total ($P_{\text{diesel}}$):** `0,3702` (37,02%).

### 2.3. Formulação Matemática

1. **Variação Bruta do Combustível ($\Delta D$):**
   $$\Delta D = \frac{P_1 - P_0}{P_0} = \frac{7,26 - 5,96}{5,96} = +21,812\%$$

2. **Impacto Ponderado do Combustível na Tarifa:**
   $$\text{Impacto} = \Delta D \times P_{\text{diesel}} = 21,812\% \times 37,02\% = 8,075\%$$

3. **Fator de Atualização Contratual:**
   $$\text{Fator} = 1 + \text{Variação Total Ponderada}$$
   * Na memória de cálculo apresentada, a variação total fechou em **8,72%** (célula `F8`), gerando o multiplicador **`1,0872`** (célula `B9`).
   * *Nota técnica:* A diferença de $+0,65\%$ entre os $8,075\%$ puros do diesel e os $8,72\%$ finais decorre de componentes auxiliares vinculados a combustíveis (como Arla 32 e lubrificantes) ou arredondamentos contratuais acordados.

### 2.4. Aplicação sobre as Tarifas Vigentes

| Serviço | Tarifa Vigente até 31/03/2026 | Fator Multiplicador | Nova Tarifa em 01/04/2026 |
| :--- | :---: | :---: | :---: |
| **Transporte Prancha** | $R\$\ 8,62 / \text{km}$ | $\times 1,0872$ | **$R\$\ 9,37 / \text{km}$** |
| **Transporte Plataforma** | $R\$\ 6,10 / \text{km}$ | $\times 1,0872$ | **$R\$\ 6,63 / \text{km}$** |

---

## 3. Planilha 2: Histórico ANP (`Histórico Diesel ANP MS`)

### 3.1. Arquitetura das Abas

```
[Aba "BD"]
  │  Base bruta com 26.000+ linhas históricas da ANP (todos os combustíveis e estados).
  ▼
[Aba "Controle"]
  │  Tabela Dinâmica que filtra: ESTADO = MATO GROSSO DO SUL e PRODUTO = OLEO DIESEL.
  ▼
[Aba "Gatilho"]
     Quadro cronológico que afere a variação percentual mês a mês.
```

### 3.2. A Aba "Gatilho" e a Fórmula de Oscilação
Na aba `Gatilho`, a coluna C calcula a oscilação percentual do mês corrente em relação ao mês anterior:

$$\text{Variação Mês a Mês} = \left( \frac{\text{Preço Mês Atual} \times 100}{\text{Preço Mês Anterior}} \right) - 100$$

* **Comportamento das Oscilações:**
  * Setembro/2023: $+10,16\%$
  * Fevereiro/2025: $+5,60\%$
  * Março/2026: $+11,65\%$
  * Abril/2026: $+6,71\%$
  * Total acumulado do período analisado (soma linear de variações): **$15,95\%$**.

### 3.3. Mito do "Apito" Automático
A planilha **não avisa nem "apita" de forma automática**:
* Não possui macros em VBA, envio de e-mails nem caixas de mensagem (*pop-ups*).
* Não possui formatação condicional nativa (células coloridas em vermelho quando o limite é excedido).
* A palavra "Gatilho" é meramente o título dado à aba e à coluna de medição. A verificação depende de acompanhamento visual do analista de contratos/logística.

---

## 4. Dinâmica do Gatilho Contratual (8%)

### 4.1. Condição de Aptidão para Reajuste
O contrato estabelece uma barreira de sensibilidade mínima de **8%** para evitar renegociações contínuas por oscilações residuais de mercado:
* A variação ponderada apurada na planilha foi de **8,075%** (e **8,72%** com adicionais).
* Como $8,075\% > 8,00\%$, **o reajuste foi plenamente atingido e homologado**, autorizando a revisão das tarifas.

### 4.2. Por que o Fator não sobe na mesma proporção do Diesel?
A dúvida comum de gestores é: *"Se o Diesel subiu 21,81%, por que o frete só subiu 8,72%?"*.

* **Composição de Custos:** O combustível não representa 100% do custo de um caminhão. Outros custos essenciais incluem:
  * Mão de obra (motoristas e encargos);
  * Pneus e recapagens;
  * Manutenção mecânica preventiva e corretiva;
  * Seguro de carga e casco;
  * Depreciação e financiamento do cavalo mecânico e semirreboque.
* **Amortecimento Paramétrico:** O peso pactuado do diesel é de **37,02%**. Apenas essa parcela do frete absorve a oscilação do combustível. As demais despesas permanecem congeladas até o dissídio coletivo ou repactuação anual de índices gerais (IPCA/IGP-M).

### 4.3. Sensibilidade: Variação do Diesel vs. Fator de Reajuste

| Variação do Diesel (ANP) | Peso Contratual | Impacto na Tarifa | Fator de Atualização | Prancha ($R\$\ 8,62$) | Plataforma ($R\$\ 6,10$) |
| :---: | :---: | :---: | :---: | :---: | :---: |
| $+5,00\%$ | $37,02\%$ | $+1,85\%$ | $1,0185$ | $R\$\ 8,78$ | $R\$\ 6,21$ |
| $+10,00\%$ | $37,02\%$ | $+3,70\%$ | $1,0370$ | $R\$\ 8,94$ | $R\$\ 6,33$ |
| $+15,00\%$ | $37,02\%$ | $+5,55\%$ | $1,0555$ | $R\$\ 9,10$ | $R\$\ 6,44$ |
| **$+21,81\%$ (Caso Real)** | **$37,02\%$** | **$+8,075\%$** | **$1,0872$** | **$R\$\ 9,37$** | **$R\$\ 6,63$** |
| $+30,00\%$ | $37,02\%$ | $+11,11\%$ | $1,1111$ | $R\$\ 9,58$ | $R\$\ 6,78$ |

---

## 5. Fluxo Operacional Contínuo (Passo a Passo)

```
1. Coleta Semanal / Mensal
   └─ Baixar série histórica semanal de preços de combustíveis da ANP (Diesel S-10 / MS).

2. Alimentação da Base
   └─ Colar novas linhas no final da aba 'BD' da planilha Histórico Diesel ANP MS.

3. Atualização das Visões
   └─ Atualizar a Tabela Dinâmica na aba 'Controle' e estender as linhas da aba 'Gatilho'.

4. Verificação de Gatilho
   ├─ Variação < 8%: Nenhuma providência contratual necessária.
   └─ Variação >= 8%: Gatilho disparado formalmente.

5. Emissão da Memória de Cálculo
   ├─ Alimentar P0 (preço do último reajuste) e P1 (preço atual da semana de corte).
   ├─ Apurar o novo Fator de Atualização.
   └─ Multiplicar sobre as tarifas unitárias vigentes (R$/km).

6. Formalização com o Cliente
   └─ Submeter a Memória de Cálculo assinada à Eldorado para virada de competência.
```

---

## 6. Propostas de Melhoria e Automação no Excel

Para eliminar a necessidade de acompanhamento meramente manual na planilha `Histórico Diesel ANP MS`:

### A. Coluna de Alerta Automático (Aba Gatilho, Coluna D)
Inserir na linha 4 a fórmula condicional:
```excel
=SE(C4>=8; "🔴 REAJUSTE POSITIVO (GATILHO ATINGIDO)"; SE(C4<=-8; "🔵 REVISÃO PARA BAIXO"; "⚪ NORMAL"))
```

### B. Formatação Condicional Visual
1. Selecionar o intervalo da coluna de variação (`C4:C50`).
2. Adicionar regra para valores maiores ou iguais a `8`: preenchimento vermelho claro com texto vermelho escuro em negrito.
3. Adicionar regra para valores menores ou iguais a `-8`: preenchimento azul claro com texto azul escuro.

### C. Alinhamento de Base Acumulada
Substituir a medição simples mês a mês por uma fórmula que meça a **variação acumulada contra a data-base do último reajuste concedido** ($P_0 = R\$\ 5,96$). Isso garante que aumentos graduais (ex.: $3\%$ em um mês $+ 3\%$ no outro $+ 3\%$ no terceiro) também acionem o gatilho quando ultrapassarem os $8\%$ no acumulado.