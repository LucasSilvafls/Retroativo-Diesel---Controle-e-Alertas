Escopo do Projeto: Aplicativo de Cálculo Retroativo de Diesel

1. Arquitetura Geral e Tecnologias:

Linguagem Principal: Python para scripts de automação e lógica de cálculo.

Banco de Dados: Banco de dados SQL (recomendado PostgreSQL) hospedado no Supabase.

Framework Web: Django ou Streamlit para o frontend e interfaces de usuário.

Autenticação: Sistema integrado do Supabase para gerenciar logins seguros, permissões por usuário e criptografia de dados.

Hospedagem e Automação do Bot (Custo Zero): GitHub Actions.

2. Automação e Extração de Dados (Bot):

Objetivo: O bot deve verificar e extrair os preços médios semanais do Diesel S-10 MS publicados pela ANP.

Funcionamento: O bot não precisa de API direta com o usuário. Ele será programado via GitHub Actions (arquivo YAML na pasta .github/workflows) para rodar e executar o script Python automaticamente de acordo com um cronograma semanal (padrão cron).

Armazenamento: Os dados extraídos serão salvos diretamente na tabela correspondente no banco de dados do Supabase.

3. Lógica e Regras de Negócio:

Cálculo Paramétrico: Conforme demonstrado na memória de cálculo (exemplo: contrato Cassiano Casagrande Ltda. x Eldorado), utilizar a fórmula paramétrica com o peso específico do diesel e fator de atualização para ajustar as tarifas por quilômetro (como Prancha e Plataforma).

Gatilho de Contrato: Implementar uma regra de gatilho (por exemplo, 5% de variação acumulada do preço do diesel) para determinar se a revisão e o cálculo retroativo devem ser aplicados ou se as tarifas permanecem as mesmas.

Adaptação por Empresa: O sistema web deve permitir a configuração de regras de negócio específicas para cada empresa ou operação cadastrada (como operações de logística ou construção de estradas), utilizando o mesmo banco de dados.
