# Fase 6: Importações (plano)

Fase 5 aprovada pelo dono em 03/12/2026. Base: integracoes.md (System One), financeiro.md (Repasses, Contas a receber, Conciliação e Open Finance), seguranca.md, fases.md e plano-fase-0.md (a Fase 6 usa prévia que não grava nada e mantém bloqueados os dados da agência).

Combinado em 03/12/2026: as pendências ficam para o fim. O que depende do dono é feito com um padrão, testado com dados de exemplo e anotado em `pendencias.md`.

## O que já existe (feito nos ajustes do Financeiro)
- Área de conferência dos movimentos do banco: nada vira lançamento sem confirmação, o mesmo movimento nunca entra duas vezes e o pagamento de fatura nunca vira despesa.
- Importação de OFX (conta e fatura).
- Clientes da Pluggy, do Inter Empresas e do Sicredi PJ. As chaves ficam só nas variáveis de ambiente, que ainda estão vazias.
- O id da autorização da Pluggy é colado à mão: ainda não há o widget.

A Fase 6 completa isso e acrescenta o System One. **Trello fica para depois**, como está em fases.md.

Proposta: **dois blocos**. Você valida cada um no navegador e aprova a fase no fim do bloco B.

## Bloco A: System One (shows por arquivo)
1. **Importar arquivo** (Eventos › Importar do System One): aceita .xlsx ou .csv exportado do System One.
   - Ainda não temos o arquivo real, então as colunas são **escolhidas na tela** (data, nome do show, cidade, UF, casa ou local, status, cachê, código do show no System One).
   - O mapeamento fica salvo para as próximas vezes. Os testes usam um arquivo fictício.
2. **Prévia**: cada linha aparece como **novo**, **atualiza** (o que muda, campo a campo), **igual** (nada muda), **antes do corte** (repetido anterior a novembro, não é alterado) ou **erro**, com o motivo. A prévia não grava nada.
3. **Confirmar** grava só as linhas novas e as atualizações, numa única operação.
   - O show recebe origem "importação" e o código do System One.
   - Importar o mesmo arquivo de novo não duplica nada.
4. **Repetido** é identificado pelo código do System One. Sem código, vale a mesma data, a mesma cidade e um nome parecido.
   - **Só são atualizados repetidos de novembro em diante** (integracoes.md). Ver a decisão 1.
5. **Dados da agência bloqueados**: telefone, e-mail, WhatsApp, documento e responsável de contratantes e casas **nunca** são lidos do arquivo, mesmo que existam colunas com esses dados.
   - Entram só dados do show que o próprio artista fez: data, nome, cidade, local, status e cachê.
   - O nome do contratante entra como texto no show, sem criar cliente no CRM.
6. **Financeiro**: show confirmado importado lança cachê e comissão como qualquer show, com as mesmas regras.
   - Show já passado e antes da data de corte entra só como histórico, sem lançamento. Ver a decisão 2.
7. Cada importação fica registrada: quem fez, quando, nome do arquivo e quantas linhas foram criadas e atualizadas.

## Bloco B: Open Finance e conciliação
1. **Autorizar banco pela Pluggy dentro do app** (Financeiro › Bancos): o botão abre o widget oficial da Pluggy.
   - A autorização acontece no ambiente do banco e o app nunca vê a senha.
   - Antes de abrir, um **aviso de consentimento** explica o que é compartilhado (contas, saldos e movimentos, só leitura), por quanto tempo e que dá para revogar a qualquer momento.
   - O id da autorização e a validade do consentimento são guardados sozinhos.
2. **Validade do consentimento**: aviso no Painel do dia e em Bancos **15 dias antes** de vencer, com o botão "Renovar autorização".
   - Vencido: aviso claro, importação pausada e histórico mantido.
   - Desligar a conexão revoga a autorização na Pluggy.
3. **Busca automática**: botão "Buscar movimentos agora" e uma rotina diária (no mesmo agendamento dos avisos, pendência 19).
   - Cada busca pega desde a última sincronização, com folga de alguns dias. Repetidos são ignorados.
4. **CSV como contingência**, além do OFX (financeiro.md): escolher as colunas de data, descrição e valor, ou entrada e saída separadas, com prévia.
5. **Conciliação** (nova aba do Financeiro, por caixa e período, só para quem tem Financeiro):
   - movimentos do banco **sem lançamento** correspondente;
   - lançamentos pagos **sem movimento no banco**;
   - sugestões de pares com o mesmo valor e data próxima, para confirmar com um toque.
6. **Recebimento de quarta**: na tela de Recebimentos, o crédito do banco que bate com o esperado da quarta aparece como sugestão.
   - O financeiro confirma e o recebimento é registrado já ligado ao movimento. Diferenças aparecem em destaque, como hoje.
   - Parcelas do CRM entram na mesma regra.

## Quem vê o quê
| Quem | Importar System One | Bancos, consentimento e conciliação |
|---|---|---|
| Administrador | sim | sim |
| Financeiro (editar) | não | sim |
| Vendedor e Produção | não | não |

## Testes obrigatórios (TDD)
- A prévia não grava nada, nem no System One nem no CSV.
- Colunas de contato (telefone, e-mail, documento) nunca chegam ao banco, mesmo presentes no arquivo.
- Importar o mesmo arquivo duas vezes não duplica shows nem lançamentos.
- Repetido anterior ao corte não é alterado. De novembro em diante, só os campos que mudaram.
- Show confirmado importado gera um cachê e uma comissão só. Histórico antes do corte não gera lançamento.
- Consentimento vencendo avisa 15 dias antes. Vencido pausa a importação sem apagar movimentos.
- Conciliação mostra os dois lados certos, e um movimento já conciliado não aparece de novo.
- A sugestão do recebimento de quarta acha o crédito certo e confirmar não duplica o recebimento.
- Permissões: só o administrador importa do System One; Financeiro (editar) concilia.

## Decisões técnicas (minhas, dá para mudar)
- Código no pacote `@djboss/eventos` (System One) e no `@djboss/financeiro` (conciliação), conversando só por funções públicas.
- A leitura de planilha reaproveita a do CRM (xlsx, csv do Excel com acentos, limite de 2.000 linhas).
- Widget da Pluggy carregado no navegador. O token de uso único é gerado pelo servidor, e as chaves nunca vão ao navegador.
- Migração nova, só acrescentando:
  - código do System One no show;
  - registro de importações;
  - mapeamento de colunas salvo;
  - ligação do movimento ao recebimento.

## Decisões do dono (com o padrão que vou usar até você responder)
1. **"Atualiza repetidos a partir de novembro"**: de qual ano? Padrão: **shows de 01/11/2026 em diante**. Repetidos anteriores ficam como estão.
2. **Shows passados importados geram lançamento no financeiro?** Padrão: **não**. Shows antes de 01/11/2026 entram só na agenda, como histórico, para não criar receitas e comissões antigas que nunca foram lançadas. De novembro em diante, geram normalmente.
3. **Aviso de consentimento**: 15 dias antes de vencer (configurável na Configuração).

## Fica para outras fases
- Trello: visualização do quadro para a equipe (fase posterior).
- Exportações para contabilidade, PDF, XLSX e CSV (Fase 7).
