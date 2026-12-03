# Fase 7: Relatórios e exportações (plano)

Fase 6 aprovada pelo dono em 03/12/2026. Base: fases.md (Fase 7), financeiro.md (Visões e alertas), eventos.md (só o verde conta como confirmado), seguranca.md (vendedor vê só a própria carteira; exportar a base é ação sensível), integracoes.md (exportações para contabilidade) e as pendências das fases anteriores que ficaram para cá.

Combinado em 03/12/2026: as pendências ficam para o fim. O que depende do dono é feito com um padrão, testado com dados de exemplo e anotado em `pendencias.md`.

## O que já existe
- No Financeiro: DRE, Fluxo de caixa, Saúde do caixa, Metas, Orçamento e Conciliação.
- Margem por show (Fase 3), funil do CRM (Fase 5) e push de avisos (falta agendar, pendência 19).
- A aba **Relatórios** existe, mas só mostra "em breve".

A Fase 7 junta tudo na aba Relatórios e acrescenta o que falta. Proposta: **três blocos**. Você valida cada um no navegador e aprova a fase no fim do bloco C.

## Bloco A: Relatórios
1. **Diário, semanal e mensal** (Relatórios › Financeiro):
   - entradas, saídas e resultado do período, com PJ e PF sempre separados;
   - comparação com o período anterior e com o mesmo período do ano passado;
   - abertura por categoria, com o que mais subiu e o que mais caiu;
   - gráfico de barras simples, legível no celular.
2. **Mês a mês**: os últimos 12 meses lado a lado, geral e por categoria. Dá para escolher a categoria.
3. **Shows** (Relatórios › Shows):
   - por mês: quantidade de shows, cachê bruto, comissão, custos e margem;
   - por cidade e por contratante: quantos shows e quanto rendeu;
   - **só o verde conta como confirmado**; amarelos aparecem à parte como "em aberto", e cancelados também à parte.
4. **Comercial por carteira** (Relatórios › Comercial):
   - funil, propostas enviadas, fechamentos, taxa de fechamento e valor fechado por vendedor;
   - o **vendedor vê só a própria carteira**; o administrador vê todas e o total.
5. **Previsão de caixa por histórico** (Relatórios › Previsão): próximos 6 meses por caixa.
   - Usa o que já está lançado (previsto) mais o padrão dos anos anteriores para o mesmo mês (janeiro costuma ser mais fraco).
   - Mostra uma faixa (pessimista, provável, otimista) e explica de onde vem cada número. Ver a decisão 2.

## Bloco B: Dívidas e consórcio
6. **Painel de dívidas** (Relatórios › Dívidas): tudo que é parcelado, balão anual ou fixo com prazo.
   - Para cada dívida: parcelas pagas e restantes, próximos vencimentos, quanto falta pagar e quanto foi pago no ano.
   - **Juros pagos**: com o valor financiado informado no cadastro da dívida, juros = total das parcelas menos o valor financiado. Ver a decisão 3.
   - **Imóvel**: despesa fixa comum (categoria "Imóvel", caixa PJ), sem relatório à parte (decisão do dono, 03/12/2026). O balão aparece no painel como qualquer outra dívida.
7. **Simulador de consórcio da van** (Relatórios › Consórcio):
   - você informa a carta de crédito, o prazo, a taxa de administração, o fundo de reserva, o seguro, o reajuste anual e o lance (se houver);
   - o simulador mostra a parcela, o custo total, quanto do caixa PJ ela ocupa e a folga que sobra;
   - usa a **sobra média real** do caixa PJ (ver a decisão 4);
   - compara com financiamento (taxa informada por você) e com juntar o valor na Reserva empresarial;
   - simulações podem ser salvas com um nome. É só cálculo: não cria lançamento nem dívida.

## Bloco C: Exportações e resumo semanal
8. **Exportações** (botão em cada relatório e em Relatórios › Exportar):
   - **para o contador**: lançamentos do período e caixa escolhidos, em XLSX e CSV, com colunas fixas: data, competência, descrição, categoria, valor, forma de pagamento, conta ou cartão, status e se tem comprovante;
   - **relatórios em PDF e XLSX**: DRE, mês a mês, shows e dívidas;
   - quem não tem Financeiro não exporta valores; o vendedor só exporta a própria carteira;
   - toda exportação fica registrada (quem, quando, o quê) na auditoria;
   - **exportar tudo** (todos os lançamentos ou toda a base do CRM) é ação sensível (seguranca.md): pede de novo o código do app autenticador. Ver a decisão 5.
9. **Resumo semanal** (toda segunda, ver a decisão 1):
   - card no Painel do dia e notificação push;
   - traz o resultado da semana passada por caixa, os shows desta semana, as contas a pagar e a receber, o recebimento de quarta esperado e os alertas abertos;
   - cada pessoa recebe só o que pode ver (sem Financeiro, o resumo não tem valores).
10. **Lembrete mensal de revisão de permissões** (ficou da Fase 1): no dia 1º, aviso para o administrador revisar usuários ativos e permissões, com link para Usuários.

## Quem vê o quê
| Quem | Financeiro, previsão, dívidas e consórcio | Shows | Comercial | Exportar |
|---|---|---|---|---|
| Administrador | sim | sim, com valores | todas as carteiras | tudo (exportar tudo pede código) |
| Financeiro | sim (precisa de Relatórios e Financeiro) | sim, com valores | não | relatórios financeiros e para o contador |
| Vendedor | não | só datas e status, sem valores | só a própria carteira | só a própria carteira |
| Produção | não | só datas e status, sem valores | não | não |

## Testes obrigatórios (TDD)
- Totais por período batem com os lançamentos: PJ e PF nunca se misturam; fatura de cartão não entra como despesa; despesa sem valor fica fora dos totais; cancelado não conta.
- Comparação com o período anterior e com o ano passado usa as datas certas (semana de segunda a domingo, no fuso de São Paulo).
- Relatório de shows: só verde conta como confirmado; amarelo e cancelado aparecem à parte; comissão de 20% e margem iguais às da página do show.
- Vendedor vê e exporta só a própria carteira; sem Financeiro, nenhum valor aparece em relatório, exportação ou resumo semanal.
- Previsão: com histórico usa o mesmo mês dos anos anteriores; sem histórico usa a regra da decisão 2; lançamentos previstos entram uma vez só.
- Dívidas: parcelas pagas e restantes, saldo e juros batem com os lançamentos; dívida quitada sai da lista de abertas.
- Consórcio: parcela e custo total conferidos com um caso calculado à mão; reajuste anual e lance aplicados certos.
- Exportações: CSV com acentos e separador que o Excel abre direto; XLSX com valores como número (não texto); a exportação é registrada na auditoria; exportar tudo sem o código é recusado.
- Resumo semanal: gerado uma vez por semana por pessoa, sem repetir se a rotina rodar duas vezes.

## Decisões técnicas (minhas, dá para mudar)
- Pacote novo `@djboss/relatorios` (previsto no plano-fase-0). Ele só lê, pelas funções públicas do financeiro, dos eventos e do CRM, e nunca grava lançamentos.
- Gráficos feitos no próprio app (SVG), seguindo a skill dataviz: cores da paleta terra e verde, leitura certa nos temas claro e escuro.
- PDF com a mesma biblioteca da ficha de produção (pdf-lib).
- XLSX com uma biblioteca nova só de escrita (exceljs). CSV com separador ";" e acentos que o Excel abre direto.
- Resumo semanal e lembrete mensal entram na rotina diária que já existe (`/api/avisos/enviar`), sem novo agendamento.
- Migração nova, só acrescentando:
  - valor financiado da dívida (opcional);
  - simulações de consórcio salvas;
  - registro dos resumos semanais enviados.

## Decisões do dono (com o padrão que vou usar até você responder)
1. **Semana e resumo semanal**: semana de segunda a domingo; resumo na **segunda às 8h**, junto com os avisos do dia.
2. **Previsão por histórico**: média do mesmo mês nos anos anteriores. Sem um ano de histórico, usa a média dos últimos 3 meses. A faixa vai de 20% abaixo a 20% acima do provável.
3. **Juros das dívidas**: calculados só quando o valor financiado é informado. Sem ele, o painel mostra "juros: informe o valor financiado".
4. **Sobra do caixa no consórcio**: média do resultado realizado do PJ nos **últimos 6 meses**. A parcela "cabe" se ocupar até **30% da sobra**; de 30% a 50% fica em atenção; acima de 50%, não cabe.
5. **Exportar tudo**: pede de novo o código do app autenticador. Exportar um período ou um relatório só registra na auditoria.
6. **Colunas para o contador**: as do item 8. Se o contador pedir outro layout, ajusto.

## Fica para outras fases
- Assistente com IA para buscar e filtrar em linguagem natural (Fase 8).
- Envio do resumo semanal por e-mail ou WhatsApp (Fase 9). Na Fase 7, só push e Painel do dia.
- Trello (fase posterior).
