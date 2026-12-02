# CRM e contratos

## Ficha do cliente
- Só o nome é obrigatório. Os demais campos são opcionais e podem ser preenchidos depois.
- Indicador de completude, por exemplo "60% do cadastro".
- Blocos:
  - Identificação: nome ou razão social, nome fantasia, tipo (pessoa física ou jurídica) e CNPJ.
  - Consulta de CNPJ: ao informar o CNPJ, busca os dados públicos da Receita Federal (via API pública, como a BrasilAPI) e preenche razão social, situação cadastral, endereço, atividade principal e data de abertura.
  - Contatos: responsável, cargo, WhatsApp, e-mail, Instagram e outros.
  - Local: endereço, cidade, capacidade e dias de funcionamento.
  - Histórico: shows realizados, valores, datas e observações.
  - Documentos: contratos gerados, notas e anexos.
  - Etiquetas.

## WhatsApp
- Cada número vira um botão que abre a conversa direta com o contato, sem texto pré-preenchido.
- O número é normalizado para o formato 55 + DDD + número. Exemplo: 47997336996 vira 5547997336996.

## Importação de planilha
- Importa nome e telefone, cria o cliente como "cadastro incompleto" e evita duplicados por telefone ou CNPJ.
- Campos são completados depois, sem reimportar.

## Etiquetas editáveis
- Tipo de evento: formatura, expo, rodeio, casa noturna, festa privada, prefeitura, corporativo, clube.
- Capacidade da casa: até 300, 300 a 800, 800 a 2.000, acima de 2.000.
- Dias que a casa abre: segunda a domingo, em múltipla escolha.
- Região: cidade e estado, com grupos de rota (por exemplo, "Curitiba" ou "Litoral PR").
- Pagamento: cachê fixo ou percentual.
- Origem: Instagram, WhatsApp, indicação, prospecção.
- Temperatura: quente, morno, frio.
- Estágio: lead, win (cliente fechado), perdido.
- O usuário cria etiquetas próprias, com nome e cor.

## Funil e opções
- Etapas: lead, qualificado, proposta enviada, negociação, fechado (gera evento) ou perdido. Histórico de cada etapa com data.
- Opções (holds) com data de validade e alerta antes de vencer.
- Alerta de lead parado por X dias, para o vendedor.
- Tabela de cachês por casa e cidade, para consultar valores anteriores.

## Busca de dobras e planejamento de rota (Fase 5)
- Filtros combinados: estado, cidade, dia de funcionamento, tempo sem show, etiqueta e estágio.
- Filtros salvos com nome, por exemplo "Paraná, sem show há 6 meses".
- Busca de dobra: a partir de um show fechado (cidade e data), lista casas próximas, abertas no dia e sem show recente, ordenadas por margem no simulador, com o marcador de cor.

## Pós-venda e reativação
- Lembrete após o show, feedback registrado e sugestão de próxima data com base no intervalo usado pela casa.
- Filtro para contratantes e casas sem contato há 6 meses ou mais.
- Parcerias com casas: três datas negociadas por ano, espaçadas de 2 a 3 meses.

## Painel
- Conversão por origem e tempo de resposta.

## Entrada de leads
- Formulário para link na bio e site. Entrada de lead já estruturada.
- WhatsApp e Instagram: entrada manual na v1. Automação por API oficial fica para fase posterior.

## Contrato e venda
- Ao fechar a venda, o sistema gera o contrato a partir de um modelo .docx com campos marcados.
- Campos: {contratante}, {data}, {cidade}, {valor}, {forma_de_pagamento}, {parcelas}.
- Os campos são preenchidos com os dados da venda. O arquivo gerado fica salvo no evento, com versão e data.
- O modelo é carregado pelo dono, separado do código. Sem modelo, o sistema mostra aviso e não gera contrato.
- Estrutura pronta na Fase 5. O modelo real entra quando o dono carregar o arquivo.
- Texto jurídico do modelo: revisão por advogado antes de uso.
- Venda fechada gera o evento e as parcelas a receber no financeiro.