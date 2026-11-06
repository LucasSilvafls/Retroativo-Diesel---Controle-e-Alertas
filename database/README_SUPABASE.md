# 🗄️ Guia de Configuração do Supabase (Etapa 2)

Este guia orienta a aplicação da modelagem completa do banco de dados PostgreSQL no **Supabase**, incluindo tabelas, segurança por linha (RLS), views analíticas de gatilho em tempo real e seeds de dados oficiais da ANP (MS) e do contrato da Eldorado Celulose.

---

## 🚀 1. Opção Recomendada: Execução em 1 Clique (Single Script)

Criamos o arquivo consolidado **`database/00_migracao_completa.sql`**, que contém todo o ecossistema na ordem exata de dependências.

### Passo a Passo no Painel do Supabase:

1. Acesse o seu projeto no [Supabase Dashboard](https://supabase.com/dashboard).
   *(Se ainda não tiver um projeto criado, clique em **"New Project"**, dê o nome de `retroativo-diesel` e selecione a região `São Paulo (sa-east-1)`).*
2. No menu lateral esquerdo, clique no ícone do **SQL Editor** (ícone `>_`).
3. Clique em **"New Query"** (ou `+`).
4. Abra o arquivo [`database/00_migracao_completa.sql`](./00_migracao_completa.sql), copie todo o seu conteúdo e cole no editor do Supabase.
5. Clique no botão verde **RUN** (ou pressione `Ctrl + Enter`).
6. Mensagem de sucesso esperada: `Success. No rows returned` (ou confirmação dos comandos executados).

---

## 🧱 2. Estrutura Criada no Banco de Dados

### Tabelas Centrais (`public`)
| Tabela | Finalidade |
| :--- | :--- |
| `clientes` | Cadastro corporativo das tomadoras de serviço (ex: Eldorado Brasil Celulose). |
| `contratos` | Regras contratuais, $P_0$, peso do diesel ($37,02\%$), tipo e percentual de gatilho ($8\%$). |
| `servicos_contrato` | Tarifas vigentes em $R\$/km$ (Transporte Prancha $R\$\ 8,62$, Plataforma $R\$\ 6,10$). |
| `historico_anp` | Série histórica semanal oficial da ANP para Diesel S-10 em Mato Grosso do Sul. |
| `historico_reajustes` | Registro auditável de repactuações passadas com fator, vigência e usuário aprovador. |
| `perfis_usuario` | Integração com Supabase Auth (`ANALISTA`, `GESTOR`, `ADMIN`). |

### Views e Procedures de Inteligência
* **`vw_painel_gatilhos`**: View em tempo real que calcula dinamicamente a variação bruta ($\Delta D\%$), impacto ponderado ($\%$) e se o contrato está apto para reajuste com base na última semana cadastrada da ANP.
* **`vw_historico_reajustes_detalhado`**: Visão executiva das memórias de cálculo já homologadas.
* **`fn_homologar_reajuste`**: Procedure transacional que, ao ser executada pelo Gestor, atualiza o histórico, recalcula as tarifas dos serviços e faz a virada da data-base ($P_0 \to P_1$) em uma única transação atômica.

---

## 🔑 3. Configuração das Chaves no Arquivo `.env`

Após rodar o script no Supabase:

1. No menu lateral do Supabase, clique em **Project Settings** (ícone de engrenagem no canto inferior) $\rightarrow$ **API**.
2. Copie os valores e crie um arquivo chamado `.env` na raiz do projeto (ou copie a partir de `.env.example`):

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsIn...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsIn...

# ANP Dados Abertos
ANP_DATA_SOURCE_URL=https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/shpc/dsas/ca/ca-ultimas-semanas.csv
```

---

## 🧪 4. Validação Automática da Conexão

Após preencher o arquivo `.env`, execute o validador automático no terminal:

```bash
python database/validar_supabase.py
```

O script fará o teste de integridade de ponta a ponta:
* ✅ Conexão HTTP com Supabase REST API;
* ✅ Presença das 6 tabelas com contagem de registros;
* ✅ Execução da view `vw_painel_gatilhos` exibindo o contrato piloto da Eldorado Brasil com status `🚨 APTO_REAJUSTE`.
