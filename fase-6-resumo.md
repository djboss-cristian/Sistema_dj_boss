# Fase 6 — Importações (resumo)

Status: blocos A e B prontos e testados; aguardando aprovação.

## Bloco A — Importar do System One

Onde fica: Agenda › **Importar do System One** (só administradores).

O que faz:
- Lê a exportação do System One em .xlsx ou .csv, com até 2.000 linhas por vez.
- Mostra uma **prévia** antes de gravar. Cada linha aparece como Novo, Atualiza, Sem mudança, Antes do corte ou Com erro.
- Sugere qual coluna do arquivo é cada informação (data, nome, cidade, status, cachê…). Dá para trocar, e a escolha fica guardada para a próxima vez.
- Telefone, e-mail, documento, responsável, endereço e Instagram são descartados assim que o arquivo é lido. A tela lista quais colunas foram ignoradas.
- Show já cadastrado é reconhecido pelo código do System One ou, sem código, pela mesma data, mesma cidade e nome parecido.
- Show cadastrado de 01/11/2026 em diante é atualizado. O financeiro (cachê, comissão, recebimento) acompanha.
- Show novo anterior a 01/11/2026 entra como **histórico**: aparece na agenda, mas não lança cachê nem comissão. A página do show avisa isso e esconde o "esperado no recebimento".
- Show com recebimento já pago não tem cachê, data ou status mudados pela importação.
- Importar o mesmo arquivo de novo não duplica nada.
- Cada importação fica registrada (quem, quando, quantos criados, atualizados e pulados) e aparece no fim da tela.

Testado:
- 16 testes novos. No total, 405 testes passando e typecheck sem erros.
- No navegador, com um arquivo fictício de 4 linhas:
  - a prévia mostrou 3 novos e 1 com erro ("linha sem data"), e as colunas Telefone e E-mail apareceram como ignoradas;
  - a importação criou 3 shows;
  - importar de novo deu 0 novos e 2 sem mudança, e o show de agosto apareceu como antes do corte;
  - a página do show histórico mostra a origem e não tem telefone nem e-mail.

Conferido com a planilha real (só a estrutura, nada gravado): 82 linhas, das quais 79 entram e 3 dão erro. Para isso, a importação passou a entender "Blocked" e "Confirmed", aceitar reserva sem cidade ("A definir") e show fora do Brasil (país na coluna UF). 3 testes novos.

Pendências deste bloco: itens 24, 25 e 26 de `pendencias.md`.

## Bloco B — Open Finance e conciliação

Onde fica: Financeiro › **Bancos**, Financeiro › **Conciliação** (aba nova) e Financeiro › **Recebimentos**.

O que faz:
- **Autorizar banco (Open Finance)**: antes de abrir a janela da Pluggy, a tela explica o que será compartilhado, por quanto tempo e como desligar. Só abre depois de "Concordo". O app não vê nem guarda senha de banco.
- **Validade da autorização**: cada conexão mostra até quando vale. Faltando 15 dias, aparece aviso em Bancos, no Painel do dia e nas notificações. Dá para renovar sem perder nada.
- **Autorização vencida**: a busca fica pausada, mas os movimentos já importados continuam.
- **Desligar**: revoga a autorização na Pluggy. Se a Pluggy não responder, a conexão continua ligada e a tela avisa.
- **Buscar movimentos agora** e uma **rotina diária** (endereço /api/bancos/sincronizar, que precisa ser agendado).
- **Extrato em CSV ou planilha** (contingência): escolher as colunas, ver a prévia (nada é gravado), depois importar. Importar o mesmo arquivo de novo não duplica.
- **Conciliação**: por período, mostra três listas:
  - movimentos do banco sem lançamento, com sugestão de par para confirmar com um toque;
  - lançamentos pagos que não aparecem no banco;
  - recebimentos de quarta registrados sem o crédito do banco.
  Pagamento em dinheiro e compra no cartão ficam de fora.
- **Recebimentos**: se o banco mostra um crédito que parece ser o depósito da quarta, a tela sugere. Ao confirmar, o recebimento é registrado com o valor e a data do banco e fica ligado a esse crédito. Cancelar o recebimento solta o crédito de novo.

Testado:
- 23 testes novos (16 de conciliação e bancos, 7 de recebimento com crédito). No total, 428 testes passando, typecheck sem erros e build do app ok.
- No navegador, com um extrato CSV fictício de 3 linhas:
  - a prévia mostrou 3 novos, e a importação os mandou para conferir;
  - na Conciliação, o PIX do contador veio com a sugestão "É o lançamento Contador", e confirmar ligou os dois;
  - em Recebimentos, o crédito fictício de R$ 7.600,00 apareceu como sugestão da quarta 16/12; confirmar registrou com a data e o valor do banco;
  - o aviso de consentimento do Open Finance abre e avisa que faltam as chaves da Pluggy.

Corrigido durante a conferência:
- **Login travando no código de segurança**: o código era aceito, mas o Painel do dia não abria. Quando o app fazia mais de 5 consultas ao mesmo tempo, a conexão com o banco de dados travava no pooler do Supabase. Agora cada conexão manda uma consulta por vez.
- A Conciliação usava só o primeiro dia do mês como período; agora usa o mês inteiro.
- Com a aba nova, a página do Financeiro rolava para o lado; agora só a barra de abas rola.

Pendências deste bloco: itens 27, 28, 29 e 30 de `pendencias.md`.
