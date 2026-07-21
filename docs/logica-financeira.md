# Lógica financeira do Baby Quebrei

## 1. Objetivo do produto

O Baby Quebrei deve substituir o controle manual feito na aba **Anual** da planilha financeira por uma experiência rápida e orientada a decisões.

O produto não deve ser apenas um cadastro de salário e despesas. Sua principal função é responder, de forma simples, perguntas como:

- Quanto dinheiro tenho disponível hoje?
- Quanto posso gastar hoje sem prejudicar o restante do mês?
- Quando receberei novamente?
- Em qual data meu saldo ficará negativo se eu mantiver este ritmo?
- Quanto devo ter no fim do mês ou em uma data futura?
- O que estava planejado e o que realmente aconteceu?

O usuário registra apenas os eventos financeiros. Datas, recorrências, saldos e projeções devem ser calculados automaticamente.

---

## 2. Lógica identificada na planilha original

A aba **Anual** organiza cada ano como uma sequência diária contendo:

- data;
- saldo acumulado;
- total de saídas do dia;
- total de entradas do dia;
- resultado líquido do dia.

A lógica essencial pode ser representada assim:

```text
resultado_do_dia = entradas_do_dia - saídas_do_dia
saldo_do_dia = saldo_do_dia_anterior + resultado_do_dia
```

Quando não há uma saída registrada em uma data futura, a planilha utiliza um valor padrão de gasto diário. Isso cria uma previsão conservadora:

```text
se existe saída informada:
    saída_projetada = saída_informada
senão:
    saída_projetada = orçamento_diário_padrão
```

Essa previsão diária é a parte mais importante do comportamento original. Ela permite que o usuário enxergue o efeito acumulado de seus hábitos antes que o dinheiro acabe.

### Problema do fluxo antigo

Na planilha, vários gastos de um mesmo dia eram somados dentro de uma única fórmula, por exemplo:

```text
= 26,82 + 24,09 + 13,35 + 8,50
```

Para atualizar o controle, o usuário precisava localizar a data, abrir a célula, editar a fórmula e evitar erros. No produto, cada movimentação deve ser um registro independente, e a soma diária deve ser automática.

---

## 3. Conceitos financeiros

### 3.1 Saldo inicial

Valor disponível no início do período de projeção. Pode ser informado manualmente ou obtido do último dia calculado.

### 3.2 Entrada

Qualquer valor que aumenta o saldo:

- salário;
- renda extra;
- reembolso;
- transferência recebida;
- venda;
- ajuste positivo.

### 3.3 Saída

Qualquer valor que reduz o saldo:

- despesa fixa;
- compra cotidiana;
- parcela;
- assinatura;
- transferência enviada;
- ajuste negativo.

### 3.4 Movimentação realizada

Entrada ou saída que já ocorreu. Ela deve substituir qualquer estimativa equivalente na apuração do realizado.

### 3.5 Movimentação prevista

Entrada ou saída conhecida que ainda ocorrerá, como salário, aluguel, assinatura ou parcela.

### 3.6 Recorrência

Regra que gera movimentações futuras automaticamente. Exemplos:

- salário todo dia 25;
- aluguel todo dia 5;
- assinatura mensal;
- parcela com data de término;
- pagamento semanal.

### 3.7 Orçamento diário padrão

Estimativa de gastos variáveis para dias futuros sem movimentações variáveis registradas. Não representa uma cobrança real: é uma reserva de consumo usada para tornar a projeção mais realista.

### 3.8 Saldo projetado

Saldo esperado em uma data futura, considerando:

- saldo atual;
- entradas previstas;
- despesas previstas;
- gastos já realizados;
- orçamento diário para datas futuras.

---

## 4. Modelo de dados conceitual

### Perfil financeiro

```text
id
moeda
saldo_inicial
data_do_saldo_inicial
orcamento_diario_padrao
inicio_do_dia_financeiro
```

### Movimentação

```text
id
tipo: entrada | saída
status: prevista | realizada
valor
data
descrição
categoria_id (opcional)
recorrencia_id (opcional)
criada_em
```

### Recorrência

```text
id
tipo: entrada | saída
valor
descrição
frequência: semanal | mensal | anual
dia_de_execução
data_inicial
data_final (opcional)
quantidade_de_repetições (opcional)
ativa
```

### Categoria

```text
id
nome
tipo: entrada | saída | ambos
cor (opcional)
```

Categorias devem ser opcionais no registro rápido. Exigi-las a cada lançamento recriaria o atrito da planilha.

---

## 5. Motor de projeção

### 5.1 Período

O motor deve calcular um intervalo diário, normalmente entre hoje e o fim dos próximos 12 meses.

### 5.2 Preparação dos eventos

Antes do cálculo:

1. carregar movimentações realizadas dentro do intervalo;
2. carregar movimentações previstas;
3. expandir recorrências em ocorrências datadas;
4. evitar duplicidade entre uma ocorrência prevista e sua confirmação realizada;
5. agrupar entradas e saídas por data.

### 5.3 Cálculo diário

Para cada data em ordem cronológica:

```text
entradas = soma das entradas da data
saídas_conhecidas = soma das saídas realizadas e previstas da data
```

Para datas passadas e para hoje, nunca se deve inventar um gasto realizado. O orçamento diário aparece apenas como comparação entre previsto e realizado.

Para datas futuras:

```text
gasto_variável_projetado = orçamento diário padrão
```

Despesas fixas previstas são somadas ao orçamento diário, pois possuem naturezas diferentes:

```text
saídas_projetadas = despesas conhecidas + gasto variável projetado
resultado_do_dia = entradas - saídas_projetadas
saldo_do_dia = saldo_anterior + resultado_do_dia
```

> Decisão importante: a planilha original substituía o valor diário padrão quando havia uma saída informada. No produto, a recomendação é separar despesas conhecidas de orçamento variável. Assim, um aluguel não elimina a previsão de alimentação daquele dia.

### 5.4 Orçamento diário adaptativo

Em uma evolução futura, o orçamento padrão pode ser substituído por uma média baseada no comportamento real:

```text
média diária recente = gastos variáveis realizados nos últimos N dias / N
```

O usuário deve poder escolher entre:

- valor fixo configurado;
- média dos últimos 30 dias;
- meta mensal restante dividida pelos dias restantes.

### 5.5 Saldo disponível seguro

O saldo bancário não é necessariamente dinheiro livre. O produto deve destacar um saldo seguro:

```text
saldo_seguro = saldo_atual
             - despesas previstas até a próxima entrada principal
             - reserva de gastos variáveis do período
```

### 5.6 Limite disponível para hoje

Uma primeira versão pode usar:

```text
disponível_para_variáveis = saldo_atual
                          + entradas até a próxima renda principal
                          - despesas fixas até a próxima renda principal
                          - reserva mínima desejada

limite_diário = máximo(0, disponível_para_variáveis / dias_restantes)
```

Esse valor deve ser apresentado como referência, não como autorização para gastar.

---

## 6. Fluxos principais

### 6.1 Configuração inicial

O usuário informa uma única vez:

1. saldo disponível hoje;
2. salário ou outras rendas recorrentes;
3. despesas fixas e seus vencimentos;
4. orçamento médio para gastos cotidianos;
5. reserva mínima que deseja preservar, se houver.

O sistema gera imediatamente a projeção dos próximos meses.

### 6.2 Registro rápido

O principal fluxo cotidiano deve exigir apenas:

1. valor;
2. entrada ou saída;
3. confirmação.

Preenchimentos automáticos:

- data: hoje;
- status: realizada;
- categoria: última utilizada ou “Sem categoria”.

Descrição, categoria e alteração de data ficam disponíveis, mas não devem bloquear o registro.

### 6.3 Confirmação de uma previsão

Quando chega a data de uma despesa ou receita prevista, o usuário pode:

- confirmar o valor;
- editar o valor real;
- adiar;
- ignorar somente esta ocorrência;
- encerrar a recorrência.

### 6.4 Consulta

O usuário alterna entre:

- **Hoje:** orientação imediata e registro rápido;
- **Mês:** entradas, saídas, orçamento e saldo final;
- **Ano:** linha diária do saldo e períodos de risco;
- **Movimentações:** histórico pesquisável e editável.

---

## 7. Visão “Hoje”

Informações prioritárias:

- saldo atual;
- saldo seguro;
- quanto ainda pode gastar hoje;
- gasto realizado hoje;
- dias até a próxima renda;
- próxima despesa relevante;
- alerta caso exista risco de saldo negativo.

Exemplo de orientação:

```text
Hoje você pode gastar até R$ 62 sem comprometer seu planejamento.
Mantendo o ritmo atual, chegará ao próximo salário com R$ 740.
```

A mensagem deve explicar o motivo do alerta e indicar uma ação concreta.

---

## 8. Visão “Mês”

Deve apresentar:

- total de entradas;
- despesas fixas;
- gastos variáveis;
- saldo previsto no fim do mês;
- planejado versus realizado;
- média de gasto diário;
- limite diário para o restante do mês;
- calendário ou lista cronológica de eventos.

O usuário deve conseguir tocar em um dia para visualizar ou adicionar movimentações.

---

## 9. Visão “Ano”

Esta visão substitui diretamente a aba **Anual** da planilha.

### Elemento principal

Gráfico ou linha do tempo do saldo projetado diariamente.

### Informações necessárias

- saldo no início e no fim de cada mês;
- total de entradas e saídas mensais;
- menor saldo previsto;
- datas em que o saldo fica negativo;
- datas das principais entradas;
- meses com maior comprometimento;
- comparação entre projeção e resultado real.

### Interações

- selecionar um mês;
- tocar em um ponto para ver os eventos do dia;
- alternar entre realizado, projetado e ambos;
- ajustar temporariamente uma receita ou despesa para simular cenários.

### Cores

- verde: saldo com margem confortável;
- amarelo: saldo positivo, mas próximo do limite;
- vermelho: saldo projetado negativo;
- neutro: eventos ainda não confirmados.

As cores devem complementar valores e textos, nunca ser o único indicador.

---

## 10. Alertas e orientações

Exemplos de alertas úteis:

- “Mantendo este ritmo, seu saldo ficará negativo em 18 de agosto.”
- “Você gastou 24% acima da média diária nesta semana.”
- “Há R$ 1.250 em despesas previstas antes do próximo salário.”
- “Sua renda entrou. Deseja confirmar o valor previsto?”
- “Reduzindo R$ 15 por dia, você termina o mês com R$ 450.”

Evitar mensagens genéricas ou moralistas. O sistema deve informar consequências e oferecer alternativas.

---

## 11. Regras de integridade

- Valores financeiros devem ser armazenados em centavos inteiros, evitando erros de ponto flutuante.
- Toda movimentação deve possuir data, tipo e valor maior que zero.
- O sinal negativo é consequência do tipo “saída”; o usuário informa sempre um valor positivo.
- Alterações em recorrências não devem reescrever movimentações passadas já realizadas.
- Uma ocorrência prevista confirmada deve ser vinculada à movimentação realizada correspondente.
- Exclusões devem preferencialmente ser reversíveis.
- Mudanças no saldo inicial exigem recálculo de toda a projeção posterior.
- O fuso horário do usuário deve determinar o dia financeiro.

---

## 12. Persistência e privacidade

### Primeira versão local

Pode armazenar os dados no próprio navegador. É simples e não exige conta, mas deve oferecer:

- exportação de backup;
- importação de backup;
- aviso de que limpar os dados do navegador pode apagar o histórico.

### Versão com conta

Quando houver sincronização:

- dados devem ser protegidos em trânsito e em repouso;
- o usuário deve conseguir exportar e excluir seus dados;
- nenhuma informação financeira deve ser compartilhada sem consentimento explícito.

---

## 13. Escopo recomendado do MVP

### Incluir

- configuração de saldo atual;
- entradas e despesas recorrentes mensais;
- orçamento diário padrão;
- registro rápido de entradas e saídas;
- cálculo diário do saldo;
- visão Hoje;
- visão mensal;
- visão anual com projeção;
- alertas de saldo negativo;
- persistência local;
- backup e restauração em arquivo.

### Adiar

- integração bancária automática;
- leitura de notificações bancárias;
- compartilhamento familiar;
- investimentos;
- aconselhamento financeiro automatizado avançado;
- categorização por inteligência artificial;
- sincronização entre dispositivos.

---

## 14. Critérios de sucesso

O MVP será bem-sucedido se o usuário conseguir:

1. concluir a configuração inicial em poucos minutos;
2. registrar uma despesa cotidiana em poucos segundos;
3. entender sua situação sem interpretar uma planilha;
4. identificar antecipadamente a primeira data de saldo negativo;
5. consultar quanto pode gastar até a próxima renda;
6. manter o controle por semanas sem sentir que está “alimentando um sistema”.

---

## 15. Exemplo completo

Configuração:

```text
Saldo hoje: R$ 1.000
Salário: R$ 4.000 no dia 25
Aluguel: R$ 1.200 no dia 5
Internet: R$ 120 no dia 10
Orçamento diário: R$ 50
Reserva mínima: R$ 300
```

Em uma data futura comum, sem eventos conhecidos:

```text
entradas = R$ 0
despesas conhecidas = R$ 0
gasto variável projetado = R$ 50
resultado do dia = -R$ 50
```

No dia do aluguel:

```text
entradas = R$ 0
despesas conhecidas = R$ 1.200
gasto variável projetado = R$ 50
resultado do dia = -R$ 1.250
```

No dia do salário:

```text
entradas = R$ 4.000
despesas conhecidas = R$ 0
gasto variável projetado = R$ 50
resultado do dia = R$ 3.950
```

Cada resultado é acumulado sobre o saldo do dia anterior, formando a linha anual.

---

## 16. Decisões que ainda precisam ser tomadas

- O orçamento diário será aplicado em todos os dias ou apenas em dias sem gasto variável realizado?
- Uma compra realizada hoje reduz o limite de hoje ou também redistribui o limite dos próximos dias?
- O saldo inicial será informado manualmente ou conciliado com uma conta bancária?
- Transferências entre contas próprias aparecerão como movimentações neutras?
- O usuário poderá manter várias contas ou o MVP trabalhará com um saldo consolidado?
- Qual margem define os estados confortável, atenção e crítico?

Essas decisões não impedem o início do MVP, mas devem ser fechadas antes da implementação definitiva do motor de projeção.
