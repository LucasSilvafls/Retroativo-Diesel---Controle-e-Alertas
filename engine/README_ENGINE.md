# 🧮 Core Engine de Cálculo Matemático (Etapa 4)
**Sistema Retroativo Automático de Reajuste Tarifário de Diesel**  
**Cliente Piloto:** Eldorado Brasil Celulose | **Transportadora:** Cassiano Casagrande Locações e Transportes  

---

## 📌 1. Visão Geral

O **Core Engine** é o núcleo matemático e paramétrico do sistema, responsável por:
1. Processar a variação oficial dos preços de combustíveis da ANP (Diesel S-10 no MS);
2. Calcular o impacto ponderado na planilha de custos com base no peso pactuado do combustível ($37,02\%$);
3. Avaliar as condições de disparo do **Gatilho Contratual Duplo** (`BRUTO` vs `PONDERADO`);
4. Aplicar o fator de atualização sobre as tarifas unitárias vigentes ($R\$/\text{km}$);
5. Gerar o espelho formal executivo da **Memória de Cálculo** idêntica à planilha acordada com a Eldorado Brasil;
6. Executar a rotina transacional de homologação e **virada de data-base** ($P_0 \to P_1$).

O módulo foi implementado em **Python** (com suporte à precisão decimal estrita via `Decimal` e CLI completa) e paralelamente em **TypeScript/JavaScript ESM** (para integração direta com Next.js na Etapa 5).

---

## 📐 2. Formulação Matemática

### 2.1. Variação Bruta do Combustível ($\Delta D$)
$$\Delta D\% = \left( \frac{P_1 - P_0}{P_0} \right) \times 100$$
* $P_0$: Preço base do diesel na data do último reajuste (ex: $R\$\ 5,9600$ em 30/06/2025).
* $P_1$: Preço apurado na semana de corte da ANP (ex: $R\$\ 7,2600$ na semana de 21 a 28/03/2026).
* **Resultado:** $\Delta D\% = +21,8121\%$.

### 2.2. Impacto Ponderado do Combustível na Tarifa
$$\text{Impacto Puro}\% = \Delta D\% \times P_{\text{diesel}}$$
* $P_{\text{diesel}}$: Peso pactuado do diesel no custo total ($0,3702$ ou $37,02\%$).
* **Resultado:** $21,8121\% \times 37,02\% = +8,0748\%$.

### 2.3. Variação Total Ponderada e Componentes Adicionais
$$\text{Variação Total}\% = \text{Impacto Puro}\% + \text{Componentes Adicionais}\%$$
* No contrato da Eldorado Celulose, há uma previsão pactuada de $+0,6500\%$ referente a insumos diretos vinculados ao diesel (como Arla 32 e lubrificantes) ou arredondamento de corte:
$$\text{Variação Total}\% = 8,0748\% + 0,6500\% = 8,7248\%$$

### 2.4. Fator de Atualização Contratual ($F$)
$$F = 1 + \left( \frac{\text{Variação Total}\%}{100} \right)$$
* Fator puro: $1 + 0,080748 = \mathbf{1,0807}$
* Fator acordado com adicionais: $1 + 0,087248 = \mathbf{1,0872}$ *(4 casas decimais)*.

### 2.5. Tarifas Unitárias Reajustadas ($T_1$)
$$T_{1, s} = \text{round}(T_{0, s} \times F, 2)$$
* **Transporte Prancha:** $R\$\ 8,62 \times 1,0872 = R\$\ 9,37166 \rightarrow \mathbf{R\$\ 9,37 / km}$ ($+R\$\ 0,75$, $+8,70\%$).
* **Transporte Plataforma:** $R\$\ 6,10 \times 1,0872 = R\$\ 6,63192 \rightarrow \mathbf{R\$\ 6,63 / km}$ ($+R\$\ 0,53$, $+8,69\%$).

---

## 🎯 3. Mecânica do Gatilho Duplo

O sistema suporta contratos com duas regras distintas de sensibilidade:

| Modalidade | Métrica de Avaliação | Limite Típico | Condição de Disparo |
| :--- | :--- | :---: | :--- |
| **`BRUTO`** | Variação direta do Diesel ($\Delta D\%$) | $\pm 8,00\%$ | $\Delta D\% \ge 8,00\%$ ou $\le -8,00\%$ |
| **`PONDERADO`** | Impacto ponderado na tarifa ($\text{Impacto}\%$) | $\pm 8,00\%$ | $\text{Impacto}\% \ge 8,00\%$ ou $\le -8,00\%$ |

### Classificação de Status
* 🚨 **`APTO_REAJUSTE`**: Variação atingiu ou superou o gatilho contratual positivo.
* 🔵 **`REVISAO_PARA_BAIXO`**: Variação atingiu ou superou a barreira negativa (deflação do combustível).
* ⚪ **`MONITORAMENTO_NORMAL`**: Oscilação dentro da banda de tolerância contratual.

---

## 💻 4. Como Executar e Testar

### 4.1. Via Linha de Comando (CLI Python)

```bash
# Executa o caso real Eldorado x Casagrande
python engine/calc_cli.py eldorado

# Gera espelho JSON formal da memória de cálculo
python engine/calc_cli.py eldorado --json

# Exibe matriz de sensibilidade (simulação de -10% a +30% de diesel)
python engine/calc_cli.py sensibilidade

# Simulação livre com parâmetros customizados
python engine/calc_cli.py simular --p0 6.00 --p1 6.80 --peso 0.3702 --tipo PONDERADO --gatilho 8.00

# Simula homologação atômica e virada de data-base P0 -> P1
python engine/calc_cli.py homologar --p0 5.96 --p1 7.26 --fator 1.0872
```

### 4.2. Executar Suíte de Testes Automatizados

```bash
# Testes unitários em Python (9 testes com 100% de cobertura matemática)
python -m unittest engine/test_calc_engine.py

# Testes unitários em JavaScript/TypeScript (6 testes via Node.js nativo)
node --test engine/test_calc_engine.mjs
```

---

## 📦 5. Integração com TypeScript e Next.js (Etapa 5)

Os arquivos [`engine/calc_engine.ts`](./calc_engine.ts) e [`engine/calc_types.ts`](./calc_types.ts) fornecem tipagem rigorosa para consumo direto nos componentes de UI, rotas de API e geradores de PDF da Etapa 5:

```typescript
import { CalcEngine } from '@/engine/calc_engine';

const resultado = CalcEngine.calcularReajuste({
  preco_base_p0: 5.96,
  preco_apurado_p1: 7.26,
  peso_diesel: 0.3702,
  tipo_gatilho: 'PONDERADO',
  percentual_gatilho: 8.0,
  componentes_adicionais_perc: 0.65,
  servicos: [
    { nome_servico: 'Transporte Prancha', unidade_medida: 'Km', tarifa_vigente: 8.62 },
    { nome_servico: 'Transporte Plataforma', unidade_medida: 'Km', tarifa_vigente: 6.10 }
  ]
});

console.log(resultado.fator_atualizacao); // 1.0872
console.log(resultado.status_gatilho);   // 'APTO_REAJUSTE'
```
