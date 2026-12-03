# Fase 5: CRM, contratos e simulador

Status: **aprovada pelo dono em 03/12/2026** (blocos A a D). Pendências 10, 22 e 23 seguem abertas em `pendencias.md`.

Plano aprovado em `plano-fase-5.md`, dividido em quatro blocos. O dono valida cada bloco no navegador antes do próximo.

## Bloco A: ficha do cliente, carteira, etiquetas e importação

Situação: **pronto para validação do dono** (02/12/2026).

### O que foi feito

**Ficha do cliente** (CRM › nome do cliente)

- Só o nome é obrigatório. Os outros campos são:
  - tipo (pessoa física ou jurídica), CNPJ, razão social e nome fantasia;
  - endereço, cidade e UF;
  - capacidade, que mostra a faixa: até 300, 300 a 800, 800 a 2.000 ou acima de 2.000;
  - dias de funcionamento e observações.
- "Cadastro X% completo" conta 10 itens e lista o que falta. O CNPJ não conta para pessoa física.
- Contatos:
  - campos: responsável, cargo, WhatsApp, e-mail, Instagram e outros;
  - o botão de WhatsApp abre a conversa direto;
  - um contato removido fica guardado e libera o número.
- O botão "Abrir no Waze" leva ao endereço da casa.
- "Consultar CNPJ na Receita" (BrasilAPI):
  - só o CNPJ sai do sistema;
  - situação cadastral, atividade, data de abertura e razão social são sempre atualizadas;
  - endereço, cidade, UF e nome fantasia só são preenchidos se estiverem vazios.
- O histórico de shows mostra os shows ligados ao cliente e a data do último confirmado. O cachê aparece só para quem tem Financeiro.

**Carteiras**

- O vendedor vê só a própria carteira. O administrador vê todas, com o nome do dono da carteira.
- Cliente repetido, pelo mesmo CNPJ ou pelo mesmo WhatsApp de um contato, fica com quem cadastrou primeiro.
  - Na própria carteira, o aviso é "Já existe um cliente com este CNPJ".
  - Na carteira de outro vendedor, o aviso mostra só o nome do cliente e diz que só o administrador transfere.
- A transferência é feita só pelo administrador, sempre com motivo, e fica registrada na ficha.

**Etiquetas** (CRM › Etiquetas)

- As 20 etiquetas da especificação já vêm cadastradas, em seis grupos: tipo de evento, região, pagamento, origem, temperatura e estágio. O sétimo grupo, "Outras", serve para as etiquetas novas.
- O usuário cria etiquetas novas com grupo e cor.
- As etiquetas são marcadas na ficha e servem de filtro na lista.

**Lista do CRM**

- Busca por nome, nome fantasia ou razão social.
- Filtros: cidade, UF, etiqueta e "só cadastros incompletos".
- Cada cliente mostra a barra de completude e as etiquetas.

**Importação de planilha** (CRM › Importar planilha)

- Aceita .xlsx ou .csv, inclusive o .csv salvo pelo Excel com acentos. A primeira linha precisa ter os nomes das colunas.
- A prévia aponta cada linha como nova, já cadastrada (no sistema inteiro ou repetida na planilha) ou com erro, e não grava nada.
- Na confirmação, só as linhas novas entram, na carteira de quem importou e marcadas como cadastro incompleto. A marca sai quando o cadastro é salvo na ficha.
- O limite é de 2.000 linhas por vez.

**Show ligado ao cliente** (pendência da Fase 3)

- No show, o campo "Contratante (cliente do CRM)" lista os clientes da carteira. O texto livre continua para shows antigos.
- A receita do cachê leva o cliente, também quando ele é escolhido depois. A comissão não leva.
- A página do show mostra o nome do contratante. O link para a ficha só aparece para quem tem o cliente na carteira.

### Banco de dados

- A migração `0010_crm_clientes` foi aplicada no djboss-dev.
- Ela adiciona campos ao cliente e cria as tabelas de contatos e de etiquetas do cliente. As etiquetas ganharam grupo e cor.
- Nada é apagado: cliente e contato têm bloqueio de exclusão, e as tabelas novas têm auditoria e RLS.

### Testes

- **277 testes passando**, dos quais 39 são do CRM novo.
- Os testes do CRM cobrem:
  - carteira isolada e duplicado entre carteiras;
  - transferência só pelo administrador;
  - completude e etiquetas;
  - importação: prévia sem gravar, duplicados e repetir sem duplicar;
  - consulta de CNPJ com resposta simulada (encontrado, não encontrado e falha);
  - leitura de .xlsx e de .csv;
  - bloqueio de exclusão.
- Os testes de eventos ganharam um caso novo: a receita do cachê leva o cliente.
- Também passaram a verificação de tipos e o build de produção.
- No navegador, como "Dono (exemplo)" e só com dados fictícios, foram testados:
  - cadastro e edição da ficha;
  - contato com WhatsApp;
  - etiquetas;
  - show ligado ao cliente;
  - importação de um .csv fictício: 2 importados, 1 repetido pulado e 2 com erro.

### Achados durante o teste

- A BrasilAPI recusava chamadas sem identificação (erro 403). Agora o sistema se identifica com um nome genérico, "DJBossSistema/1.0", sem nenhum dado do dono.
- O CNPJ de exemplo usado nos testes (11.222.333/0001-81) existe de verdade. Por isso ele não foi consultado no app e foi retirado do cliente de exemplo no djboss-dev. Nos testes automáticos ele só é usado com resposta simulada, sem sair do computador.

### Pendências do bloco A

- Item 11 de `pendencias.md`: a importação e a consulta de CNPJ estão prontas, mas nenhum dado real entra até o parecer jurídico.
- Os leads do formulário público (bloco B) vão para a carteira do dono, como registrado no plano.

**Próximo passo:** o dono valida o bloco A no navegador; depois vem o bloco B (funil, holds e entrada de leads).

## Bloco B: funil, holds e entrada de leads

### O que foi feito

- **Funil** (`/crm/funil`): seis colunas (Lead, Qualificado, Proposta enviada, Negociação, Fechado, Perdido).
  - Muda de etapa arrastando o cartão ou pelo seletor "Mover para" (celular e teclado).
  - Cada mudança fica no histórico com data, hora e quem mudou.
  - "Perdido" sempre pede o motivo. Reabrir uma perdida limpa o motivo, mas o histórico guarda.
  - Fechadas e perdidas saem do quadro 60 dias depois da última mudança.
- **Negociação** (`/crm/negociacao/[id]`): dados (título, origem, data desejada, tipo de evento, valor proposto), botões de etapa, anotações e histórico.
- **Holds**: segurar uma data com validade. Hold não é show: não entra na agenda nem no financeiro. Liberar pede motivo e o hold fica guardado.
- **Painel do dia**: "Holds vencendo" (vencendo nos próximos dias ou já vencidos com o show ainda por vir) e "Negociações paradas".
- **Configuração**: dois itens novos, "dias para negociação parada" (padrão 7) e "dias de aviso antes do hold vencer" (padrão 2).
- **Cachês por casa** (`/crm/caches`): cachês de shows confirmados por casa e cidade, com último valor e faixa. Quem tem Financeiro vê todos; o vendedor vê só os clientes da carteira dele.
- **Painel do CRM** (`/crm/painel`): conversão por origem (fechadas ÷ fechadas + perdidas) e tempo mediano até a primeira resposta.
- **Formulário público** (`/lead`, sem login): nome, cidade, UF, data desejada, tipo de evento e WhatsApp.
  - Vira cliente (cadastro incompleto) na carteira do dono e negociação na etapa Lead, com origem "Formulário do site".
  - WhatsApp já cadastrado: a negociação vai para o cliente existente, sem avisar quem enviou.
  - Proteção: campo isca (robô recebe "enviado" e nada é gravado), limite de 5 envios por hora por origem e 200 por dia no total.
  - O IP não é guardado: só um resumo (hash) junto com o dia, para contar os envios.
- Ficha do cliente: nova seção "Negociações" com atalho para abrir uma.
- Abas no CRM: Clientes, Funil, Cachês, Painel.

### Banco de dados

- A migração `0011_crm_funil` foi aplicada no djboss-dev: tabelas de negociação, histórico, hold e envios públicos.
- Negociação e hold não podem ser apagados; o histórico não pode ser alterado nem apagado. Todas têm auditoria e RLS.

### Testes

- **300 testes passando**, 23 novos (funil, holds, alertas, cachês, painel, formulário público e configuração).
- Também passaram a verificação de tipos e o build de produção.
- No navegador, como "Dono (exemplo)" e com dados fictícios: abrir negociação, mudar etapa, anotar, segurar data e ver o alerta no Painel do dia e o cartão no funil. O formulário `/lead` foi enviado sem login e mostrou a confirmação.
- Não testados no navegador (a sessão expirou por inatividade e eu não digito senha nem código): arrastar no quadro, janela do motivo de perda, telas de Cachês e Painel do CRM. Estão cobertos pelos testes automáticos na parte de regras.

### Pendências do bloco B

- O link público é `/lead`. Falta o dono decidir onde divulgar (bio, site) depois que o sistema estiver no ar.
- "Fechado" ainda não cria o show: isso vem no bloco D, junto com o contrato.

**Próximo passo:** o dono valida o bloco B no navegador; depois vem o bloco C.

## Bloco C: simulador, proposta, filtros salvos e busca de dobra

### O que foi feito

- **Simulador** (`/crm/simulador`), novo pacote `@djboss/simulador`:
  - Rota (origem, cidade do show, segunda cidade se for dobra) com distância digitada à mão, ida e volta.
  - Carro: km/l, preço do litro e a data do preço, mais até 8 praças de pedágio. Aéreo ou ônibus: passagem por pessoa e a data da cotação.
  - Alimentação sempre em linha própria, com a marcação "contratante cobre". Aba Outros com até 8 custos avulsos (valor por pessoa quando informado). Sem hospedagem.
  - Cachê, comissão (20% de padrão) e imposto pela alíquota da Configuração.
  - Rateio do custo fixo do mês ÷ shows do mês (verdes e amarelos) mais este, e a margem com o marcador da Configuração (mesmas regras da Fase 3).
  - Rota com pedágios e custos de Outros podem ser salvos com nome e reaproveitados ("Usar").
  - A análise interna só aparece para quem tem Financeiro. O vendedor vê as entradas e a proposta, e só escolhe clientes da carteira. A Produção não tem acesso.
- **Proposta em PDF** (botão "Baixar proposta"): leva só nome de exibição, contratante, data, cidade, cachê e o que está incluído. Nunca leva custos, margem, comissão, rateio ou marcador.
- **Filtros combinados** na lista do CRM: dia de funcionamento, "sem show há N meses", estágio, além de cidade, UF e etiqueta. Podem ser salvos com nome ("Meus filtros") e apagados. Cada filtro é de quem salvou e sempre respeita a carteira.
- **Busca de dobra** (`/crm/dobras`): a partir de um show confirmado, lista as casas da carteira dentro do raio, abertas no dia da semana do show e sem show recente.
  - Com Financeiro, km/l e preço do litro: ordena pela margem do simulador, com o marcador.
  - Casas sem localização aparecem numa lista à parte. Há botão para localizar as cidades e um campo para corrigir à mão.
- **Localização**: cada cidade é buscada uma vez no OpenStreetMap, e só o nome da cidade e a UF saem do sistema.
- **Configuração**: novo item "raio da busca de dobra" (padrão 300 km).
- Abas do CRM: Clientes, Funil, Cachês, Painel, Simulador e Dobras.

### Banco de dados

- A migração `0012_crm_simulador` foi aplicada no djboss-dev.
  - Tabelas novas: simulação, rota salva, modelo de Outros, filtro salvo e localização de cidade.
  - Simulação, rota, modelo e localização não podem ser apagados (rota e modelo são só retirados da lista). Filtro salvo pode ser apagado pelo dono dele. Todas têm auditoria e RLS.

### Testes

- **335 testes passando**, 35 novos, que cobrem:
  - margem e marcador exatamente em 60% e 50%, em centavos inteiros;
  - a proposta sem nenhum dado interno, no objeto e no texto do PDF;
  - "sem show há 6 meses";
  - carteira isolada na busca de dobra e nos filtros salvos;
  - localização com um mapa simulado (nenhuma chamada real ao OpenStreetMap nos testes).
- Também passaram a verificação de tipos e o build de produção.
- Não testei no navegador: a sessão está deslogada, e eu não digito senha nem código. As telas precisam da validação do dono.

### Pendências do bloco C

- **Alimentação coberta pelo contratante**: a linha fica marcada, mas continua somando nos custos (leitura conservadora). Se a intenção for zerar, é uma troca de uma linha. O dono decide.
- A margem da busca de dobra é uma **estimativa**: usa a distância em linha reta × 2, uma pessoa e o cachê do último show confirmado da casa. A tela avisa isso.
- O formulário do simulador tem 8 linhas fixas de pedágio e 8 de Outros. Se faltar, dá para aumentar.
- O arquivo `AGENTS.md` na pasta não é deste trabalho e não foi incluído no commit.

**Próximo passo:** o dono valida o bloco C no navegador; depois vem o bloco D.

## Bloco D: contrato, fechar venda, parcelas, pós-venda e reativação

### O que foi feito

- **Fechar venda** (na tela da negociação, botão "Fechar venda e criar o show"):
  - Cria o show confirmado (origem CRM) no cliente da negociação, com o dono da carteira como vendedor.
  - Liga o show à negociação, move para "Fechado" com registro no histórico e converte o hold ativo em "Virou show".
  - Dois cliques ao mesmo tempo, ou o reenvio do formulário, devolvem o mesmo show. Nada é criado duas vezes: a negociação fica travada enquanto a venda é fechada.
  - O botão "Fechado" saiu da troca rápida de etapa. Fechar agora é sempre pelo formulário, que cria o show junto.
  - Depois de fechada, a negociação mostra "Ver o show" e "Ficha de produção". A ficha nasce do show na primeira vez que é aberta, já preenchida com os dados dele.
- **Parcelas a receber** (decisão 2):
  - "À vista" continua como antes: um cachê e uma comissão, no recebimento da quarta seguinte ao show.
  - "Parcelado" (de 2 a 24 parcelas) cria um cachê e uma comissão por parcela.
  - Cada parcela entra no recebimento da quarta seguinte ao vencimento dela. A comissão é proporcional; a última parcela fica com o arredondamento.
  - A competência continua sendo o mês do show.
  - A soma das parcelas precisa ser igual ao cachê, e a tela mostra a soma enquanto a pessoa digita. Há o botão "Dividir igual, mês a mês".
  - Na tela do show aparecem as parcelas. Quem edita o Financeiro pode refazer a forma de pagamento, mas parcela já recebida não muda.
  - Em Financeiro › Recebimentos, cada parcela aparece na quarta dela, com a marcação "1/3". Registrar o recebimento da quarta paga só a parcela daquela quarta.
- **Contrato**:
  - O dono envia o modelo .docx em Configuração › Modelo de contrato. O sistema confere o arquivo e avisa os campos que o modelo não usa.
  - Campos: {contratante}, {data}, {cidade}, {valor}, {forma_de_pagamento} e {parcelas}. Para tabela de parcelas, há também {#lista_parcelas}…{/lista_parcelas}.
  - Ao fechar a venda, o contrato é gerado sozinho, se houver modelo. Sem modelo, a venda fecha, o sistema avisa e nenhum contrato é gerado.
  - "Gerar nova versão" na tela do show e da negociação. Cada geração é uma versão nova, com data e quem gerou. Ficam guardadas no show e no cliente, e nada é apagado.
  - O contrato é baixado como .docx por um link que vale 1 minuto, sempre conferindo a carteira.
- **Pós-venda**:
  - Depois do show, a tela do show pede o retorno do contratante: nota de 1 a 5 (opcional) e o comentário.
  - Ao registrar, o sistema sugere a próxima data pelo intervalo de costume da casa (mediana entre os shows). Com menos de dois shows, sugere 90 dias depois.
  - Shows dos últimos 60 dias sem pós-venda aparecem no Painel do dia e em CRM › Reativação.
- **Reativação** (nova aba CRM › Reativação):
  - Lista os clientes da carteira sem contato há 6 meses ou mais (o número de meses pode ser mudado). Contato é o último show ou o último movimento de negociação.
  - Quem nunca teve contato vem primeiro. Quem já tem show marcado fica fora.
- **Parcerias**:
  - Na ficha do cliente, "Marcar como parceria". A meta é de três datas por ano, com 2 a 3 meses entre elas.
  - CRM › Reativação mostra, para cada parceria, quantas datas há no ano e a janela da próxima.
  - O lembrete aparece no Painel do dia a partir de 15 dias antes de a janela abrir, enquanto não houver data marcada.
- Ficha do cliente: novas seções Parceria, Contratos e Pós-venda.

### Banco de dados

- A migração `0014_crm_contrato_parcelas` foi aplicada no djboss-dev.
  - Tabelas novas: modelo de contrato, contrato, parcelas do show e pós-venda. Nenhuma pode ser apagada; parcela trocada fica guardada como inativa. Todas têm auditoria e RLS.
  - Coluna nova `cliente.parceria` (padrão: não).
  - O índice que impedia dois cachês ativos no mesmo show passou a valer por parcela. Show à vista continua com um cachê só.
- Correção: o show agora busca as categorias "Shows" e "Comissão do escritório" sempre no caixa PJ. Depois da separação PJ/PF, ele podia pegar uma categoria do PF com o mesmo nome.

### Testes

- **389 testes passando**, 30 novos:
  - fechar venda: dois cliques ao mesmo tempo criam um show só, com as parcelas uma vez. Confirmei que o teste falha quando a proteção é retirada.
  - fechar de novo devolve o mesmo show; parcelas que não somam o cachê não criam nada; negociação perdida não fecha;
  - sem modelo, nenhum contrato é gerado; só o dono troca o modelo; versões 1, 2…;
  - parcelas no recebimento de quarta: paga só a parcela da quarta e não paga duas vezes; parcela recebida não muda;
  - comissão proporcional com arredondamento;
  - CRM desligado: quem não tem CRM define parcelas, registra o recebimento e abre a ficha de produção de um show vindo do CRM; show criado sem CRM continua igual;
  - carteira isolada em fechar venda, contrato, pós-venda, parceria e reativação;
  - próxima data sugerida, situação da parceria e lista de reativação.
- Também passaram a verificação de tipos e o build de produção.
- Não conferido no navegador: a sessão expirou, e eu não digito senha nem código. As telas novas precisam ser vistas depois do login.

### Pendências do bloco D

- **Modelo de contrato** (pendência 10): até o dono enviar o .docx, nenhum contrato é gerado. A venda fecha normalmente e avisa.
- O contrato sai em .docx. Se o dono quiser PDF, é um passo a mais (conversão).
- Pós-venda e parcerias usam regras escolhidas por mim, que o dono pode mudar:
  - o pós-venda fica pendente por 60 dias depois do show;
  - o lembrete de parceria começa 15 dias antes de a janela abrir;
  - a sugestão é de 90 dias quando há menos de dois shows.

**Próximo passo:** Fase 5 aprovada em 03/12/2026. Segue a Fase 6 (importações).
