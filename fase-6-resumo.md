# Fase 6 — Importações (resumo)

Status: bloco A pronto e testado; bloco B (Open Finance e conciliação) em andamento.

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

Pendências deste bloco: itens 24, 25 e 26 de `pendencias.md`.

## Bloco B — Open Finance e conciliação

(em andamento)
