# Fase 8: Assistente com IA (plano)

Fase 7 aprovada pelo dono em 03/12/2026. Base: fases.md (Fase 8), integracoes.md (Assistente em linguagem natural), seguranca.md (permissões aplicadas no servidor, LGPD) e os filtros que já existem no CRM, na agenda e no Financeiro.

Combinado em 03/12/2026: as pendências ficam para o fim. O que depende do dono é feito com um padrão, testado com dados de exemplo e anotado em `pendencias.md`.

## A ideia em uma frase
Você escreve a pergunta, a IA só **traduz em filtros**, o sistema mostra os critérios entendidos, você confirma e a busca roda **dentro do sistema**, com as mesmas permissões de sempre. A IA nunca vê a lista de clientes, contatos, valores nem resultados.

Exemplo: "casas do Paraná sem show há 6 meses que abrem no domingo" vira
> Clientes · estado PR · sem show confirmado há 6 meses · abre no domingo. [Confirmar] [Ajustar]

São os mesmos filtros da tela de clientes (Fase 5), só preenchidos por você em linguagem natural.

## O que o assistente consulta
Cada pessoa só vê as opções a que já tem acesso:
| Assunto | Filtros que a IA pode preencher | Quem pode |
|---|---|---|
| Clientes (CRM) | estado, cidade, dia em que abre, tempo sem show, etiqueta, estágio, cadastro incompleto, nome | quem tem CRM (vendedor: só a própria carteira) |
| Agenda | período, status (verde, amarelo, cancelado), cidade ou estado, contratante | quem vê a agenda (sem valores para quem não tem Financeiro) |
| Lançamentos | período, caixa (PJ ou PF), tipo, categoria, status (pago, atrasado, sem valor), forma de pagamento | quem tem Financeiro |

Se a pergunta pede algo que a pessoa não pode ver (ex.: vendedor perguntando de lançamentos), o assistente responde que ela não tem acesso, sem gastar consulta. Se a pergunta não cabe em nenhum filtro, ele diz o que entendeu e o que ficou de fora, em vez de inventar.

## Bloco A: Núcleo (pacote novo `@djboss/assistente`)
1. **Tradutor**: manda ao modelo só a pergunta, a data de hoje e a lista de opções válidas (nomes das etiquetas, estágios, categorias e dias da semana). Recebe de volta um filtro em formato fixo, validado pelo sistema antes de usar.
2. **Critérios entendidos**: texto curto em português com cada critério, mais o que não foi entendido.
3. **Execução**: depois da confirmação, roda as funções que já existem (`listarClientes`, `listarEventos`, `listarLancamentos`), com as permissões delas. O resultado nunca volta para a IA.
4. **Origem dos dados**: cada resultado diz de onde veio ("CRM, carteira de Ana", "Agenda", "Financeiro PJ") e tem link para a tela de sempre, com os filtros já aplicados.
5. **Limite e consumo**: cada pergunta traduzida conta uma consulta. Limite mensal da empresa (ver a decisão 2), contador visível na tela. Ao chegar no limite, o assistente para até o mês seguinte e as telas de filtro continuam funcionando normalmente.
6. **Registro**: cada pergunta fica guardada (quem, quando, pergunta, filtros, tokens usados), visível para o administrador. Migração nova, só acrescentando.

## Bloco B: Tela
7. **Caixa de pergunta** em uma tela própria (menu "Assistente") e um atalho no Painel do dia.
8. **Confirmação**: os critérios aparecem como etiquetas que dá para tirar ou ajustar antes de confirmar. Nada roda sem o "Confirmar".
9. **Resultado**: lista com a origem e o link "Abrir na tela de Clientes/Agenda/Lançamentos". Dá para salvar como filtro salvo (o mesmo da Fase 5).
10. **Consumo**: "23 de 300 consultas este mês". O administrador muda o limite em Configuração.
11. **Sem chave configurada**: a tela explica que o assistente está desligado. O resto do sistema não muda.

O assistente **consulta e sugere**. Não envia mensagem, não fecha show e não altera cadastro: para agir, você usa a tela de sempre pelo link.

## Testes obrigatórios (TDD)
Os testes nunca chamam a IA de verdade: usam um tradutor de exemplo com respostas fixas.
- A pergunta do exemplo vira `{uf: PR, semShowMeses: 6, dia: dom}` e a lista bate com a tela de clientes.
- O que vai para a IA tem só a pergunta, a data e as opções: nenhum nome de cliente, contato, valor ou resultado.
- Vendedor só recebe a própria carteira; sem Financeiro, nada de lançamentos nem valores; pedido fora da permissão é recusado sem gastar consulta.
- Filtro inválido vindo da IA (estado que não existe, 500 meses, categoria inventada) é recusado ou corrigido, nunca executado.
- Nada roda antes da confirmação.
- Limite mensal: a consulta acima do limite é recusada; o contador zera no mês seguinte; a pergunta recusada por permissão não conta.
- Toda pergunta fica no registro.

## Decisões técnicas (minhas, dá para mudar)
- IA da Anthropic (Claude), pela biblioteca oficial (`@anthropic-ai/sdk`). Modelo `claude-opus-5-5`, com esforço baixo (a tarefa é curta) e saída em formato fixo validada por esquema.
- Chave da API só em variável de ambiente (`ANTHROPIC_API_KEY`, fora do código). Você cria a chave no console da Anthropic e coloca no `.env.local`. Eu não peço nem vejo a chave.
- A busca em si continua sendo feita pelas funções dos pacotes CRM, eventos e financeiro. O pacote do assistente só traduz, confere e chama essas funções.
- Migração nova, só acrescentando: registro das perguntas e o limite mensal.

## Decisões do dono (com o padrão que vou usar até você responder)
1. **Modelo e custo**: `claude-opus-5-5`. Estimativa: cerca de US$ 0,01 a 0,02 por pergunta (a pergunta e as opções são curtas, e o resultado não vai para a IA). Dá para trocar por um modelo mais barato depois, se você preferir.
2. **Limite mensal**: 300 consultas por mês para a empresa toda (cerca de US$ 3 a 6). Sem limite por pessoa.
3. **O que pode ir para a IA**: a pergunta como você escreveu, a data de hoje e os nomes das etiquetas, estágios e categorias. Se alguém digitar um dado pessoal na pergunta (ex.: telefone), ele vai junto. A tela avisa para não digitar dados pessoais.
4. **Quem usa**: todos os usuários, cada um dentro das próprias permissões. O administrador pode desligar o assistente para alguém em Usuários.
5. **Registro das perguntas**: guardado por 12 meses, visível só para o administrador.

## Fica para outras fases
- Respostas em texto corrido sobre os números ("quanto gastei com combustível?") e resumos feitos pela IA: exigem mandar valores para a IA. Fica para decidir depois, com aviso de privacidade.
- Busca de dobras por linguagem natural: a busca de dobras já existe na Fase 5 e continua como está.
- WhatsApp e Instagram automáticos (Fase 9).

## Antes de começar
- Skills: superpowers:test-driven-development e superpowers:verification-before-completion (instaladas). Para a IA, a referência oficial da Anthropic (claude-api).
- Para testar no navegador com a IA de verdade, a chave precisa estar no `.env.local`. Sem ela, testo com o tradutor de exemplo e a tela de "assistente desligado".
