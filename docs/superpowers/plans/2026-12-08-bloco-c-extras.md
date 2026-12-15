# Bloco C (Extras) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar os 18 extras aprovados da seção 9 de `fase-pronto-para-uso-real.md`: financeiro, relatórios, agenda e shows, CRM e uso geral.

**Architecture:**
- **Domínio:** cada extra vive no pacote de domínio que já é dono do assunto (`financeiro`, `eventos`, `producao`, `relatorios`, `crm`, `core`), com uma tela fina em `apps/web`.
- **Dados novos:** entram numa única migração aditiva (0043).
- **Links sem login:** roteiro, agenda e datas livres usam token aleatório de 64 caracteres hex, o mesmo padrão de `ficha_documento`. O link pode expirar, pode ser revogado e nunca mostra valores.
- **Rotinas agendadas:** seguem o padrão de `/api/avisos/enviar`, com `Authorization: Bearer <CRON_SECRET>` e `autorizacaoConfere`.

**Tech Stack:** Next.js 16 (server actions, route handlers), Drizzle + Postgres/Supabase, Vitest + PGlite (`criarBancoDeTeste`), pdf-lib, exceljs, web-push. E-mail via API HTTP da Resend com `fetch`, sem dependência nova.

**Spec:** `fase-pronto-para-uso-real.md`, seção 9 (itens 1 a 18) e seção 8 (ordem dos blocos).

## Global Constraints

- **Valores e datas:**
  - dinheiro sempre em centavos (inteiro), percentual em pontos-base (10000 = 100%);
  - datas `YYYY-MM-DD` no fuso de São Paulo (`hojeEmSaoPaulo()`).
- **Migração:**
  - uma só, aditiva: `packages/db/migrations/0043_bloco_c_extras.sql`;
  - registrada em `meta/_journal.json`;
  - com gatilhos `auditar()` nas tabelas novas;
  - terminando com o bloco de RLS igual ao da 0041;
  - nada é apagado nem renomeado.
- **Dados:** testes e seed só com dados fictícios.
- **Segredos:**
  - nenhum segredo em código ou arquivo do projeto;
  - o e-mail usa `RESEND_API_KEY` e `EMAIL_REMETENTE` do ambiente. Sem eles, o envio fica desligado e a tela avisa "Envio por e-mail desligado: falta configurar.".
- **Acesso:**
  - o vendedor nunca vê o Financeiro (`bloqueadoNoFinanceiro`);
  - toda função de domínio começa com `exigir(...)` ou a permissão do módulo (`podeVerAgenda`, `podeVerRelatorioFinanceiro`...);
  - erros mostrados ao usuário são só `AcessoNegado` e `PedidoInvalido`. O resto vai para `console.error` e o usuário vê "Não foi possível concluir. Tente de novo.".
- **Links públicos (sem login):**
  - token `randomBytes(32).toString('hex')`, conferido com `/^[0-9a-f]{64}$/`;
  - resposta com `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow` e `Referrer-Policy: no-referrer`;
  - link vencido, revogado ou inválido devolve 410 com texto simples em português;
  - **nunca** mostram cachê, valores ou dados de outros shows.
- **Textos de interface:**
  - português do Brasil, frase normal (sem caixa alta), mesmo vocabulário em toda a tela;
  - os nomes dos botões são os da spec: "Duplicar", "Editar selecionados", "Recibo do cachê", "Lançar diárias", "Acerto do show", "Roteiro do dia", "Datas livres", "Próxima atividade".
- **Commits:**
  - com caminhos explícitos, mensagem em português e o rodapé `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`;
  - nunca entram: `pendencias.md`, `publicacao.md`, `docs/`, `.superpowers/`, `AGENTS.md`, `.claude/`, `rascunhos/`, `estrutura.txt`, `decisoes-bloco-a.md`, `checkup-uso-real.md`, `fase-pronto-para-uso-real.md`, `apps/web/src/lib/push.ts`;
  - `apps/web/src/app/(app)/page.tsx` tem uma mudança do dono sem commit (bloco "Assistente com IA" e o import de `tem`). Quem mexer no Painel commita só o próprio trecho: montar o arquivo a partir do `HEAD` com `git update-index --cacheinfo`, sem `git add -p`.
- **Comandos:**
  - em Bash, antes de npm: `export PATH="$PATH:/c/Program Files/nodejs"`;
  - testes com `npx vitest run <arquivo>`, typecheck com `npm run typecheck`;
  - nunca ler nem imprimir `.env.local` ou `.env.producao.local`.

## Decisões tomadas neste plano (o dono confirma no fim; vão para `pendencias.md`, item 44, na Task 17)

1. **Editar vários:** cada lançamento passa pela mesma função de edição individual. Os que não podem mudar (conciliado, juntado, em fatura paga, com rateio quando se troca o centro de custo) são pulados e contados, com o motivo. A troca nunca falha toda por causa de um item.
2. **Regras de categoria:**
   - "contém o texto", sem diferença de maiúsculas e acentos;
   - se mais de uma regra serve, vence a de texto mais longo;
   - a regra vale na importação do banco, no cupom e na sugestão do lançamento manual;
   - é criada pelo botão "Sempre usar esta categoria" que aparece ao confirmar a categoria de um lançamento importado.
3. **Alerta de orçamento:** o limite padrão é 80% (configuração `orcamento_alerta_bp`, 8000). Aparece na saúde do caixa e vai por push uma vez por categoria por mês.
4. **Recibo do cachê:**
   - só sai quando há valor recebido (receitas pagas do show);
   - o valor é a soma do que foi recebido, com o valor por extenso;
   - emitente: nome de documentos, CNPJ e endereço de Configurações. Sem CNPJ cadastrado, o recibo sai sem ele.
5. **Diária da equipe:**
   - valor por dia na configuração `diaria_equipe_centavos`; sem valor configurado, o botão avisa que falta configurar;
   - dias = do dia da primeira saída ao dia da última chegada dos deslocamentos do show, contando os dois. Sem deslocamento, 1 dia;
   - um lançamento de despesa prevista por pessoa da equipe, ligado ao show, na categoria escolhida na tela;
   - lançar de novo só cria para quem ainda não tem.
6. **Acerto pós-show:**
   - extras viram receita prevista "Extra do show";
   - descontos viram despesa prevista "Desconto no show";
   - reembolso do contratante vira receita prevista "Reembolso do contratante";
   - todos ligados ao show, com vencimento na data do show;
   - a comissão do escritório **não** incide sobre extras;
   - editar o acerto atualiza esses lançamentos enquanto estiverem previstos. Se algum já foi pago, a edição desse valor é recusada.
7. **Semanal da segunda:**
   - a rotina das 8h (11h UTC) de segunda manda o relatório da semana que terminou (referência = domingo);
   - o push abre o PDF, porque o push não carrega anexo;
   - "O que vai entrar" lista as quartas de repasse e as outras receitas previstas dos próximos 30 dias.
8. **Modelos de relatório por e-mail:** no dia 1 de cada mês, cada modelo marcado vai por e-mail com o período "mês anterior", no formato salvo, para a lista de e-mails do modelo.
9. **Agenda no Google e no iPhone:**
   - cada pessoa com acesso à agenda gera o seu próprio link (assinatura de calendário `.ics`);
   - o link tem os shows confirmados (verdes) dos últimos 90 dias em diante;
   - os cancelados dos últimos 60 dias saem como cancelados, para sumirem do calendário;
   - sem valores. A atualização segue o ritmo do Google e da Apple, de algumas horas.
10. **Chance por etapa** (`crm_chance_etapa`): lead 10%, qualificado 25%, proposta 50%, negociação 75%. A previsão ponderada soma valor × chance das negociações abertas que têm valor.
11. **Mensagens prontas:**
    - vêm 5 modelos de exemplo editáveis: proposta, cobrança do sinal, confirmação, véspera e pós-show;
    - o botão abre `https://wa.me/<telefone>?text=<texto>` e registra o envio na linha do tempo;
    - campo sem dado sai vazio, nunca o nome do campo entre chaves.
12. **Datas livres:**
    - data livre = de hoje em diante, sem show verde ou amarelo e sem hold ativo;
    - escolha de 1 a 12 meses;
    - o link expira em 30 dias (opções 7, 30 e 90);
    - o pedido entra como lead (origem "formulário") com a data desejada, com o mesmo limite de envios do formulário público.
13. **Atalhos padrão:**
    - `N` novo lançamento, `/` busca, `?` lista de atalhos, `A` agenda, `F` financeiro, `C` CRM;
    - não disparam com o foco num campo de texto nem com Ctrl, Cmd ou Alt;
    - cada pessoa muda os seus em Minhas configurações.
14. **"A configurar" no Painel (só administrador):**
    - data de início do controle;
    - saldo de abertura das contas;
    - CNPJ e nome nos documentos;
    - pessoas da equipe;
    - avisos no celular deste usuário;
    - leitura de cupom (chave de IA);
    - cada item some quando está feito.

## Review Focus

1. **Link público com token errado, vencido ou revogado** (roteiro, agenda, datas livres): espera-se 410 e texto simples, sem vazar nome de show, valores ou dados de outro link. Testes nas Tasks 8, 9 e 14.
2. **Acentos e maiúsculas:** "sao paulo" acha "São Paulo" na busca, e a regra "ipiranga" pega "POSTO IPIRANGA". Testes nas Tasks 3 e 15.
3. **Lote com itens que não podem mudar:** o resto muda, e a tela diz quantos foram pulados e por quê. Teste na Task 2.
4. **Mensagem com dado faltando:** um show sem valor ou sem data não pode deixar "{valor}" no texto. Contato sem telefone deixa o botão desativado, com o aviso "Contato sem telefone". Teste na Task 13.
5. **Datas livres com mudança:** um show cancelado depois de gerar o link libera a data, um hold vencido libera, e data passada não aparece. Teste na Task 14.

---

### Task 1: Migração 0043 e esquema

**Files:**
- Create: `packages/db/migrations/0043_bloco_c_extras.sql`
- Modify: `packages/db/src/schema.ts`, `packages/db/migrations/meta/_journal.json`

**Interfaces (Produces), tabelas Drizzle exportadas de `@djboss/db/schema`:**
- `regraCategoria` (`regra_categoria`):
  - `id`, `escopo` (`'pj' | 'pf'`, o mesmo tipo de `categoria`), `texto` (text, não vazio), `categoriaId` (FK), `subcategoriaId` (FK, nulo);
  - `criadoPor`, `criadoEm`, `apagadoEm`;
  - índice único em `(escopo, lower(texto))` onde `apagado_em is null`.
- `modeloRelatorio` (`modelo_relatorio`):
  - `id`, `nome`, `relatorio` (text, o id do relatório do gerador), `parametros` (jsonb), `enviarEmail` (bool, padrão false), `emails` (text[], padrão `{}`), `ultimoEnvio` (date, nulo);
  - `criadoPor`, `criadoEm`, `apagadoEm`.
- `acertoShow` (`acerto_show`):
  - `id`, `eventoId` (único);
  - `extrasCentavos`, `descontosCentavos`, `reembolsoCentavos` (bigint ≥ 0, padrão 0);
  - `observacao` (text);
  - `extrasLancamentoId`, `descontosLancamentoId`, `reembolsoLancamentoId` (FK lançamento, nulos);
  - `registradoPor`, `registradoEm`, `atualizadoPor`, `atualizadoEm`.
- `roteiroLink` (`roteiro_link`): `id`, `eventoId`, `token` (varchar 64 único), `expiraEm`, `revogadoEm`, `geradoPor`, `geradoEm`.
- `agendaLink` (`agenda_link`): `id`, `usuarioId`, `token` (varchar 64 único), `criadoEm`, `revogadoEm`.
- `negociacao`: colunas novas `proximaAtividade` (text, nulo) e `proximaAtividadeEm` (date, nulo).
- `modeloMensagem` (`modelo_mensagem`): `id`, `nome`, `texto`, `ordem` (int), `criadoPor`, `criadoEm`, `apagadoEm`.
- `mensagemEnviada` (`mensagem_enviada`, só inserção):
  - `id`, `clienteId` (FK), `negociacaoId` (nulo), `eventoId` (nulo), `modeloId` (nulo), `texto`, `telefone` (varchar 13);
  - `enviadoPor`, `enviadoEm`;
  - índice em `cliente_id`.
- `linkDatasLivres` (`link_datas_livres`): `id`, `token` (varchar 64 único), `meses` (text[] de `YYYY-MM`, de 1 a 12), `expiraEm`, `desativadoEm`, `criadoPor`, `criadoEm`.

- [ ] **Step 1:** Escrever o teste `packages/db/src/migracao-0043.test.ts`:
  - com `criarBancoDeTeste`, as 8 tabelas novas existem;
  - `negociacao.proxima_atividade_em` existe;
  - inserir `regra_categoria` duplicada (mesmo escopo, texto que só muda maiúscula) falha;
  - `acerto_show` com `extras_centavos = -1` falha;
  - `link_datas_livres` com `meses = '{}'` falha.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Escrever o SQL e o esquema, com gatilho `auditar()` em `regra_categoria`, `modelo_relatorio`, `acerto_show`, `roteiro_link`, `agenda_link`, `modelo_mensagem` e `link_datas_livres`. O SQL termina com o bloco de RLS. Registrar no `_journal.json`.
- [ ] **Step 4:** Rodar o teste e `npm run typecheck`. Esperado: PASS. Aplicar no banco de desenvolvimento com `npm run db:migrate`.
- [ ] **Step 5:** Commit `Bloco C: tabelas de regras, acerto, links públicos, mensagens e modelos`.

---

### Task 2: Duplicar e editar vários lançamentos (item 1)

**Files:**
- Create: `packages/financeiro/src/lote.ts`, `packages/financeiro/src/lote.test.ts`
- Modify: `packages/financeiro/src/index.ts`, a lista `apps/web/src/app/(app)/financeiro/lancamentos/` (seleção e barra "Editar selecionados"), a página do lançamento (botão "Duplicar")

**Interfaces:**
- Consumes: `criarLancamento`, `editarLancamento`, `marcarComoPago`, `obterLancamento` (`lancamentos.ts`).
- Produces:
  ```ts
  export async function duplicarLancamento(db: Db, a: Acesso, id: string, hoje?: string): Promise<string>; // novo id, previsto, vencimento = hoje
  export type MudancaEmLote =
    | { campo: 'categoria'; categoriaId: string; subcategoriaId: string | null }
    | { campo: 'centroCusto'; centroCustoId: string | null }
    | { campo: 'status'; status: 'pago'; dataPagamento: string }
    | { campo: 'status'; status: 'previsto' };
  export async function editarEmLote(db: Db, a: Acesso, ids: string[], m: MudancaEmLote): Promise<{ alterados: number; pulados: { id: string; motivo: string }[] }>;
  ```

**Regras:**
- A cópia não leva pagamento, anexo, cupom, junção, reembolso nem adiantamento.
- No máximo 200 ids por chamada (`PedidoInvalido`).
- Cada item passa pela função individual. O erro de um item vira `pulados` com a mensagem dela.

- [ ] **Step 1:** Testes:
  - `duplicarLancamento` de uma despesa paga cria uma prevista com o mesmo valor, categoria e descrição, sem `dataPagamento` nem `cupomId`;
  - `editarEmLote` de categoria em 3 lançamentos, sendo um conciliado com o banco: `alterados 2`, `pulados[0].motivo` não vazio;
  - status `pago` em lote usa a conta de cada lançamento, e o que não tem conta é pulado;
  - vendedor recebe `AcessoNegado`;
  - 201 ids dá `PedidoInvalido`.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar o domínio. Na lista: caixas de seleção, a barra "Editar selecionados" (categoria, centro de custo, status) e o resultado "N alterados, M pulados" com a lista dos motivos. No detalhe: botão "Duplicar", que abre a edição da cópia.
- [ ] **Step 4:** Rodar os testes e o typecheck. Esperado: PASS.
- [ ] **Step 5:** Commit `Financeiro: duplicar e editar vários lançamentos`.

---

### Task 3: Regras automáticas de categoria (item 2)

**Files:**
- Create: `packages/financeiro/src/regras-categoria.ts`, `packages/financeiro/src/regras-categoria.test.ts`, `apps/web/src/app/(app)/financeiro/regras/page.tsx` (e `acoes.ts`)
- Modify: `packages/financeiro/src/sugestao.ts` (`sugerirCategoria` consulta as regras primeiro), `packages/financeiro/src/importacao.ts` (categoria pela regra ao importar), `packages/financeiro/src/cupons.ts` (sugestão do cupom), a aba "Regras" em `financeiro/abas`, e a confirmação de categoria de lançamento importado (botão "Sempre usar esta categoria")

**Interfaces (Produces):**
```ts
export function normalizarTexto(s: string): string; // minúsculas, sem acento, espaços simples
export async function regraQueServe(db: Db, escopo: Escopo, descricao: string): Promise<{ categoriaId: string; subcategoriaId: string | null; regraId: string } | null>;
export async function criarRegra(db: Db, a: Acesso, d: { escopo: Escopo; texto: string; categoriaId: string; subcategoriaId?: string | null }): Promise<string>;
export async function listarRegras(db: Db, a: Acesso, escopo: Escopo): Promise<{ id: string; texto: string; categoria: string; subcategoria: string | null }[]>;
export async function removerRegra(db: Db, a: Acesso, id: string): Promise<void>;
export function termoSugerido(descricao: string): string; // primeira palavra significativa de normalizarDescricao
```

- [ ] **Step 1:** Testes:
  - a regra "ipiranga" → Combustível pega "POSTO IPIRANGA 123" e "Ipiranga Açaí";
  - entre "posto" e "posto ipiranga", vence "posto ipiranga";
  - uma regra PF não vale em PJ;
  - uma regra removida não vale;
  - criar uma regra repetida ("IPIRANGA" depois de "ipiranga") dá `PedidoInvalido("Já existe uma regra para esse texto.")`;
  - a importação de um extrato com "POSTO IPIRANGA" cria o lançamento com a categoria da regra;
  - `termoSugerido("PAG*POSTO IPIRANGA 123")` devolve um termo não vazio contido no texto normalizado.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar o domínio, a aba "Regras" (lista, criar, remover) e o botão "Sempre usar esta categoria". Exige `financeiro: editar`.
- [ ] **Step 4:** Rodar estes testes, os de `importacao` e `sugestao`, e o typecheck. Esperado: PASS.
- [ ] **Step 5:** Commit `Financeiro: regras automáticas de categoria`.

---

### Task 4: Alerta de orçamento a 80% (item 3)

**Files:**
- Modify:
  - `packages/financeiro/src/visoes.ts`: `AlertaOrcamento` ganha `alerta: boolean`, que é `percentual × 100 >= orcamento_alerta_bp` e ainda não atingido;
  - `packages/financeiro/src/configuracao.ts`: chave `orcamento_alerta_bp`, seção financeiro, padrão 8000, entre 5000 e 9900;
  - `packages/financeiro/src/saude.ts`: aviso "{Categoria} passou de 80% do mês", com o percentual vindo da configuração;
  - `packages/financeiro/src/avisos.ts`: push uma vez por categoria e mês, com a chave `orcamento:<categoriaId>:<YYYY-MM>`;
  - os testes correspondentes.

- [ ] **Step 1:** Testes:
  - limite 100000 com gasto 80000 dá `alerta: true` e `atingido: false`;
  - gasto 79999 dá `alerta: false`;
  - gasto 100000 dá `atingido: true` e `alerta: false`;
  - o texto da saúde é exatamente `"Combustível passou de 80% do mês"`;
  - com a configuração 9000, o texto diz 90%;
  - o push do mesmo mês não repete.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `Financeiro: alerta de orçamento ao passar de 80%`.

---

### Task 5: Recibo do cachê em PDF (item 4)

**Files:**
- Create: `packages/eventos/src/recibo.ts`, `packages/eventos/src/recibo.test.ts`, `apps/web/src/app/(app)/eventos/[id]/recibo/route.ts`
- Modify: `packages/eventos/src/index.ts`, a página do show (botão "Recibo do cachê", só para quem vê o financeiro do show)

**Interfaces (Produces):**
```ts
export function valorPorExtenso(centavos: number): string;
export async function dadosDoRecibo(db: Db, a: Acesso, eventoId: string): Promise<{ emitente: { nome: string; cnpj: string | null; endereco: string | null }; contratante: string; show: { nome: string; data: string; cidade: string }; recebidoCentavos: number; recebidoEm: string }>;
export async function pdfRecibo(r: Awaited<ReturnType<typeof dadosDoRecibo>>, geradoEm: string): Promise<Uint8Array>;
```

- [ ] **Step 1:** Testes:
  - `valorPorExtenso(123456)` devolve `"mil duzentos e trinta e quatro reais e cinquenta e seis centavos"`;
  - `valorPorExtenso(100)` devolve `"um real"`;
  - `valorPorExtenso(5)` devolve `"cinco centavos"`;
  - `valorPorExtenso(100000000)` devolve `"um milhão de reais"`;
  - um show sem receita paga dá `PedidoInvalido("Nenhum valor recebido deste show ainda.")`;
  - com duas receitas pagas (cachê 800000 e ajuda 200000), `recebidoCentavos` é 1000000 e `recebidoEm` é a data do último pagamento;
  - o PDF começa com `%PDF-` e tem 1 página;
  - vendedor recebe `AcessoNegado`.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar o domínio e a rota. A rota responde com `Content-Disposition` inline e segue o padrão de erro da Global Constraints.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `Shows: recibo do cachê em PDF`.

---

### Task 6: Diária da equipe (item 5)

**Files:**
- Create: `packages/eventos/src/diarias.ts`, `packages/eventos/src/diarias.test.ts`
- Modify:
  - `packages/financeiro/src/configuracao.ts`: `diaria_equipe_centavos`, seção produção, valor opcional;
  - `packages/eventos/src/index.ts`;
  - a página do show: botão "Lançar diárias", com o campo de dias (preenchido com o cálculo, editável), o valor por dia (da configuração, editável) e a categoria.

**Interfaces (Produces):**
```ts
export function diasDeViagem(deslocamentos: { saida: string; chegada: string }[], dataShow: string): number;
export async function lancarDiarias(db: Db, a: Acesso, d: { eventoId: string; dias: number; valorDiaCentavos: number; categoriaId: string }): Promise<{ criados: number; jaTinham: number }>;
```

**Regras:**
- Descrição: `"Diária da equipe: <nome>"`.
- Valor: `dias × valorDiaCentavos`.
- O lançamento é ligado ao show (`eventoId`), previsto, com vencimento na data do show.
- "Já tem" é decidido pela mesma descrição, no mesmo show, num lançamento não cancelado.
- Exige `financeiro: editar` e acesso à agenda.

- [ ] **Step 1:** Testes:
  - `diasDeViagem([{saida:'2026-12-10T08:00',chegada:'2026-12-10T12:00'},{saida:'2026-12-12T09:00',chegada:'2026-12-12T13:00'}], '2026-12-11')` dá 3;
  - sem deslocamentos dá 1;
  - com 2 pessoas na equipe, 3 dias e 8000 por dia: 2 lançamentos de 24000;
  - rodar de novo dá `criados 0` e `jaTinham 2`;
  - `dias 0` dá `PedidoInvalido`;
  - os lançamentos aparecem em `gastosDoShow`.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `Shows: diária da equipe`.

---

### Task 7: Acerto pós-show (item 10)

**Files:**
- Create: `packages/eventos/src/acerto.ts`, `packages/eventos/src/acerto.test.ts`
- Modify: `packages/eventos/src/index.ts`, a página do show (seção "Acerto do show", que só aparece em show verde com data de hoje ou passada)

**Interfaces (Produces):**
```ts
export interface AcertoDoShow { cacheCombinadoCentavos: number; extrasCentavos: number; descontosCentavos: number; reembolsoCentavos: number; totalCentavos: number; observacao: string | null }
export async function obterAcerto(db: Db, a: Acesso, eventoId: string): Promise<AcertoDoShow>; // sem registro: extras, descontos e reembolso 0
export async function salvarAcerto(db: Db, a: Acesso, eventoId: string, d: { extrasCentavos: number; descontosCentavos: number; reembolsoCentavos: number; observacao?: string | null }): Promise<void>;
```

**Regras:**
- `totalCentavos` = cachê combinado + extras − descontos + reembolso.
- Os lançamentos seguem a Decisão 6. Quando um valor volta a 0, o lançamento previsto é cancelado com o motivo "Acerto alterado".

- [ ] **Step 1:** Testes:
  - acerto com extras 50000, descontos 10000 e reembolso 30000 cria 3 lançamentos previstos ligados ao show, e o total é cachê + 70000;
  - editar os extras para 60000 atualiza o mesmo lançamento;
  - zerar os descontos cancela o lançamento;
  - com o lançamento de extras pago, mudar os extras dá `PedidoInvalido("O extra já foi recebido; não dá para mudar o valor.")`, mas a observação muda;
  - a comissão do show não muda;
  - um show amarelo dá `PedidoInvalido`.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `Shows: acerto pós-show`.

---

### Task 8: Roteiro do dia, link e PDF sem login (item 8)

**Files:**
- Create: `packages/producao/src/roteiro.ts`, `packages/producao/src/roteiro.test.ts`, `apps/web/src/app/roteiro/[token]/route.ts`
- Modify: `packages/producao/src/index.ts`, a página do show ou da produção (botões "Roteiro do dia": "Baixar PDF", "Copiar link" e "Revogar link")

**Interfaces:**
- Consumes: `abrirFicha` e as funções da ficha do grupo (`FichaGrupo`, `lerVoos`, `linkWaze`), `deslocamento` e `eventoEquipe`.
- Produces:
  ```ts
  export interface Roteiro { show: { nome: string; data: string; inicio: string | null; fim: string | null; local: string | null; endereco: string | null; cidade: string }; saidas: { tipo: string; origem: string; destino: string; saida: string }[]; passagemSom: string | null; hotel: { nome: string; endereco: string | null; telefone: string | null } | null; voos: { nome: string; voo: string; codigo: string | null }[]; contatoContratante: { nome: string; telefone: string | null } | null; equipe: { nome: string; funcao: string }[] }
  export async function montarRoteiro(db: Db, eventoId: string): Promise<Roteiro>; // sem valores
  export async function pdfRoteiro(r: Roteiro): Promise<Uint8Array>; // 1 página A4
  export async function gerarLinkRoteiro(db: Db, a: Acesso, eventoId: string, agora?: Date): Promise<{ token: string; expiraEm: Date }>; // revoga o anterior; expira 7 dias depois do show
  export async function revogarLinkRoteiro(db: Db, a: Acesso, eventoId: string): Promise<void>;
  export async function roteiroPorToken(db: Db, token: string, agora?: Date): Promise<Roteiro | null>;
  ```

**Regras:**
- O PDF é gerado na hora a partir dos dados atuais, então o link sempre mostra a versão mais nova.
- Gerar e revogar exigem a mesma permissão da ficha (`podeVerFicha` com edição).
- O contato do contratante vem da seção "contatos" da ficha. Se não houver, usa o contato principal do cliente.

- [ ] **Step 1:** Testes:
  - o roteiro de um show com cachê 1000000 não contém "1.000.000", "10.000" nem "cachê" em nenhum campo (conferir o `JSON.stringify`);
  - `roteiroPorToken` dá `null` para:
    - um token inválido (`'abc'`);
    - um token revogado;
    - um token vencido (agora = show + 8 dias);
    - o token anterior depois de gerar um novo;
    - um show apagado;
  - o PDF tem 1 página;
  - a rota com token ruim responde 410 com o texto "Este roteiro expirou ou foi substituído. Peça o link atualizado à produção.".
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar o domínio, a rota (com os cabeçalhos da Global Constraints) e os botões.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `Produção: roteiro do dia com link sem login`.

---

### Task 9: Shows confirmados no Google Agenda e no iPhone (item 9)

**Files:**
- Create: `packages/eventos/src/calendario-ics.ts`, `packages/eventos/src/calendario-ics.test.ts`, `apps/web/src/app/agenda/[token]/route.ts`
- Modify: `packages/eventos/src/index.ts`, a agenda (botão "Ver no Google Agenda ou iPhone" com o link, instruções curtas, "Gerar novo link" e "Desligar")

**Interfaces (Produces):**
```ts
export function gerarIcs(shows: { id: string; nome: string; data: string; inicio: string | null; fim: string | null; local: string | null; cidade: string; uf: string | null; status: 'verde' | 'cinza'; atualizadoEm: Date }[], agora: Date): string;
export async function gerarLinkAgenda(db: Db, a: Acesso): Promise<string>; // token; revoga o anterior da mesma pessoa
export async function desligarLinkAgenda(db: Db, a: Acesso): Promise<void>;
export async function icsPorToken(db: Db, token: string, agora?: Date): Promise<string | null>; // a pessoa precisa continuar ativa e com acesso à agenda
```

**Regras:**
- `UID` = `<id>@djboss`.
- `SUMMARY` = `"<nome> (<cidade>)"`.
- Com horário: `DTSTART;TZID=America/Sao_Paulo`. Sem horário: evento de dia inteiro (`DTSTART;VALUE=DATE`).
- `SEQUENCE` = segundos de `atualizadoEm`.
- Cancelado: `STATUS:CANCELLED`.
- Linhas com CRLF e texto escapado (`,` `;` `\n`).
- Rota com `Content-Type: text/calendar; charset=utf-8`.

- [ ] **Step 1:** Testes:
  - o ICS de um show verde com início 22:00 tem `BEGIN:VEVENT`, `DTSTART;TZID=America/Sao_Paulo:20261212T220000` e `SUMMARY:Festa Exemplo (Curitiba)`, e não contém "R$";
  - um show sem horário sai com `DTSTART;VALUE=DATE:20261212`;
  - um amarelo não entra;
  - um cancelado há 30 dias sai com `STATUS:CANCELLED`, e um cancelado há 90 dias não sai;
  - uma vírgula no nome sai escapada;
  - `icsPorToken` dá `null` para:
    - um token inválido;
    - um token desligado;
    - um usuário desativado;
    - um usuário que perdeu o acesso à agenda.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `Agenda: shows confirmados no Google Agenda e no iPhone`.

---

### Task 10: Semanal toda segunda às 8h, com o que vai entrar (item 7)

**Files:**
- Modify:
  - `packages/relatorios/src/semanal.ts`: novo campo `aEntrar` em `RelatorioSemanal`, uma seção nova no PDF ("O que vai entrar") e o teste de 1 página continuando verde;
  - `packages/relatorios/src/rotina.ts`: o resumo das segundas vira o aviso do semanal;
  - `apps/web/src/app/(app)/relatorios/semanal/page.tsx`: a seção na prévia;
  - os testes.

**Interfaces (Produces):**
```ts
// em RelatorioSemanal:
aEntrar: { quartas: { data: string; valorCentavos: number }[]; outras: { descricao: string; vencimento: string; valorCentavos: number }[]; totalCentavos: number }; // próximos 30 dias a partir do dia seguinte ao fim da semana
```

**Regras:**
- **Quartas:** as quartas de repasse (`quartasDeRepasse`) nos 30 dias, com o valor esperado.
- **Outras:** receitas previstas do escopo com vencimento nos 30 dias que não fazem parte dos repasses de quarta. No máximo 5 no PDF, com "+N".
- **Aviso da segunda:**
  - título "Relatório semanal pronto";
  - texto `"Entram R$ X nos próximos 30 dias. Toque para abrir o PDF."`;
  - link `/relatorios/semanal/pdf?referencia=<domingo>&escopo=pj`.
  - Uma vez por pessoa por segunda, só para quem tem `podeVerRelatorioFinanceiro`.

- [ ] **Step 1:** Testes:
  - com 2 quartas de 150000 e 1 receita prevista de 80000 nos 30 dias, `aEntrar.totalCentavos` é 380000;
  - uma receita a 31 dias não entra;
  - o PDF com 8 outras receitas continua com 1 página e fim ≥ margem;
  - na segunda 2026-12-14, o aviso aponta `referencia=2026-12-13`;
  - na terça, nada.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `Relatórios: semanal da segunda com o que vai entrar`.

---

### Task 11: Modelos de relatório salvos e envio por e-mail no dia 1 (item 6)

**Files:**
- Create: `packages/relatorios/src/modelos.ts`, `packages/relatorios/src/modelos.test.ts`, `apps/web/src/lib/email.ts`, `apps/web/src/app/api/relatorios/enviar/route.ts`
- Modify: `packages/relatorios/src/index.ts`, `apps/web/src/app/(app)/relatorios/gerador/page.tsx` ("Salvar como modelo", a lista "Meus modelos" e o envio por e-mail)

**Interfaces:**
- Consumes: `gerarRelatorio` / download do gerador (`gerador.ts`: relatório, formato, período, caixa).
- Produces:
  ```ts
  export async function salvarModelo(db: Db, a: Acesso, d: { nome: string; relatorio: string; parametros: Record<string, unknown>; enviarEmail: boolean; emails: string[] }): Promise<string>;
  export async function listarModelos(db: Db, a: Acesso): Promise<{ id: string; nome: string; relatorio: string; enviarEmail: boolean; emails: string[]; ultimoEnvio: string | null }[]>;
  export async function removerModelo(db: Db, a: Acesso, id: string): Promise<void>;
  export function periodoMesAnterior(hoje: string): { de: string; ate: string };
  export async function modelosParaEnviar(db: Db, hoje: string): Promise<{ id: string; nome: string; emails: string[]; arquivo: { nome: string; tipo: string; bytes: Uint8Array } }[]>; // só no dia 1; pula os já enviados hoje
  export async function marcarEnviado(db: Db, id: string, hoje: string): Promise<void>;
  // apps/web/src/lib/email.ts
  export function emailConfigurado(): boolean;
  export async function enviarEmail(d: { para: string[]; assunto: string; texto: string; anexo: { nome: string; tipo: string; bytes: Uint8Array } }): Promise<void>; // POST https://api.resend.com/emails
  ```

**Regras:**
- O modelo é de quem salvou.
- O envio gera o relatório com o acesso de quem criou o modelo. Se essa pessoa perdeu o acesso, o modelo é pulado e registrado em `console.error`.
- E-mails validados, no máximo 10 por modelo.
- Rota: Bearer `CRON_SECRET`. Sem `emailConfigurado()`, responde `{ ok: true, enviados: 0, desligado: true }`.

- [ ] **Step 1:** Testes:
  - `periodoMesAnterior('2027-01-01')` dá `{de:'2026-12-01', ate:'2026-12-31'}`;
  - `modelosParaEnviar` no dia 2 devolve vazio;
  - no dia 1, devolve o modelo marcado com o arquivo começando por `%PDF-` ou `PK`;
  - depois de `marcarEnviado`, o mesmo dia devolve vazio;
  - um e-mail inválido dá `PedidoInvalido("E-mail inválido: x@")`;
  - 11 e-mails dá `PedidoInvalido`;
  - um modelo de quem perdeu o acesso é pulado.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar. O agendamento na Vercel (diário, 9h) fica anotado em `publicacao.md` pelo controlador, sem commit.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `Relatórios: modelos salvos e envio por e-mail no dia 1`.

---

### Task 12: Próxima atividade e previsão ponderada (itens 11 e 14)

**Files:**
- Modify:
  - `packages/crm/src/funil.ts`: próxima atividade nas funções de negociação, `previsaoPonderada`, e as listas com `semProximoPasso` e `atividadeAtrasada`;
  - `packages/financeiro/src/configuracao.ts`: `crm_chance_etapa`, seção crm, tabela etapa → percentual, padrão da Decisão 10;
  - as telas do funil, da negociação e do painel do CRM;
  - os testes.

**Interfaces (Produces):**
```ts
export async function definirProximaAtividade(db: Db, a: Acesso, negociacaoId: string, d: { texto: string | null; data: string | null }): Promise<void>; // grava também uma nota no histórico
export async function previsaoPonderada(db: Db, a: Acesso): Promise<{ totalCentavos: number; porEtapa: { etapa: string; valorCentavos: number; chanceBp: number; ponderadoCentavos: number }[] }>;
// nas linhas de negociação já listadas: proximaAtividade, proximaAtividadeEm, semProximoPasso: boolean, atividadeAtrasada: boolean
```

**Regras:**
- `semProximoPasso`: etapa aberta (lead a negociação) sem texto de próxima atividade.
- `atividadeAtrasada`: data menor que hoje.
- Destaques: "Sem próximo passo" e "Atividade atrasada".
- Vendedor vê e edita só as próprias negociações (mesma regra de carteira de hoje).

- [ ] **Step 1:** Testes:
  - proposta de 1000000 + negociação de 400000 + lead sem valor: `totalCentavos` = 500000 + 300000 = 800000;
  - com a chance de proposta mudada para 6000, o total vira 900000;
  - fechado e perdido não entram;
  - negociação aberta sem atividade fica `semProximoPasso: true`;
  - atividade com data de ontem fica `atividadeAtrasada: true`;
  - vendedor não vê a de outra carteira.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `CRM: próxima atividade e previsão ponderada`.

---

### Task 13: Mensagens prontas para WhatsApp e linha do tempo do cliente (itens 12 e 15)

**Files:**
- Create: `packages/crm/src/mensagens.ts`, `packages/crm/src/mensagens.test.ts`, `packages/crm/src/linha-do-tempo.ts`, `packages/crm/src/linha-do-tempo.test.ts`, `apps/web/src/app/(app)/crm/mensagens/page.tsx` (modelos)
- Modify: `packages/crm/src/index.ts`, a página do cliente `crm/[id]` (botões das mensagens e a seção "Linha do tempo"), a negociação e o show (botão "Mensagem")

**Interfaces (Produces):**
```ts
export const CAMPOS_MENSAGEM = ['contratante', 'data', 'cidade', 'valor'] as const;
export function preencherMensagem(texto: string, d: { contratante?: string | null; data?: string | null; cidade?: string | null; valorCentavos?: number | null }): string; // {campo} sem dado vira ''
export function linkWhatsAppComTexto(telefone: string, texto: string): string; // https://wa.me/55DDDNUMERO?text=...
export async function listarModelosMensagem(db: Db, a: Acesso): Promise<{ id: string; nome: string; texto: string }[]>; // cria os 5 exemplos na primeira vez
export async function salvarModeloMensagem(db: Db, a: Acesso, d: { id?: string; nome: string; texto: string }): Promise<string>;
export async function removerModeloMensagem(db: Db, a: Acesso, id: string): Promise<void>;
export async function registrarMensagem(db: Db, a: Acesso, d: { clienteId: string; negociacaoId?: string | null; eventoId?: string | null; modeloId?: string | null; texto: string; telefone: string }): Promise<string>; // devolve o link wa.me
export type ItemLinhaDoTempo = { quando: string; tipo: 'show' | 'negociacao' | 'mensagem' | 'pagamento'; titulo: string; detalhe: string | null; href: string | null };
export async function linhaDoTempo(db: Db, a: Acesso, clienteId: string): Promise<ItemLinhaDoTempo[]>; // mais recente primeiro, até 100
```

**Regras:**
- **Formatos:** data `dd/mm/aaaa`; valor `R$ 1.234,56`, só para quem pode ver o valor da negociação ou do show.
- **Pagamentos** na linha do tempo: receitas pagas dos shows do cliente, só para quem vê o Financeiro (nunca o vendedor).
- **Telefone** do contato principal do cliente, normalizado (`55` + DDD + número).

- [ ] **Step 1:** Testes:
  - `preencherMensagem('Oi {contratante}, show {data} em {cidade} por {valor}', {contratante:'Ana', data:'2026-12-12', cidade:'Curitiba', valorCentavos:1500000})` dá `'Oi Ana, show 12/12/2026 em Curitiba por R$ 15.000,00'`;
  - sem valor, o texto não contém `{valor}`;
  - `linkWhatsAppComTexto('5541999998888', 'a b')` dá `'https://wa.me/5541999998888?text=a%20b'`;
  - `registrarMensagem` grava, e a mensagem aparece na `linhaDoTempo`;
  - a linha do tempo de um cliente com 1 show, 1 negociação com troca de etapa, 1 mensagem e 1 receita paga tem os 4 tipos, em ordem decrescente;
  - o vendedor não vê o item 'pagamento';
  - `listarModelosMensagem` na primeira vez devolve 5 modelos.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar. O botão "Mensagem" abre a escolha do modelo, mostra a prévia já preenchida (editável) e "Abrir no WhatsApp": registra e redireciona para o link. Sem telefone, o botão fica desativado com o aviso "Contato sem telefone".
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `CRM: mensagens prontas para WhatsApp e linha do tempo do cliente`.

---

### Task 14: Link público de datas livres (item 13)

**Files:**
- Create: `packages/crm/src/datas-livres.ts`, `packages/crm/src/datas-livres.test.ts`, `apps/web/src/app/datas/[token]/page.tsx` (e `acoes.ts`), `apps/web/src/app/(app)/crm/datas-livres/page.tsx`
- Modify: `packages/crm/src/index.ts`, a aba do CRM

**Interfaces:**
- Consumes: `receberLead`, `chaveDeEnvio` e os limites (`leads.ts`).
- Produces:
  ```ts
  export async function criarLinkDatasLivres(db: Db, a: Acesso, d: { meses: string[]; validadeDias: 7 | 30 | 90 }, agora?: Date): Promise<{ id: string; token: string; expiraEm: Date }>;
  export async function listarLinksDatasLivres(db: Db, a: Acesso): Promise<{ id: string; meses: string[]; expiraEm: string; ativo: boolean }[]>;
  export async function desativarLinkDatasLivres(db: Db, a: Acesso, id: string): Promise<void>;
  export async function datasLivresPorToken(db: Db, token: string, hoje: string, agora?: Date): Promise<{ meses: string[]; datas: string[] } | null>;
  export async function pedirData(db: Db, token: string, d: { nome: string; telefone: string; email?: string | null; data: string; mensagem?: string | null }, opcoes: { chave: string; agora?: Date }): Promise<void>; // valida que a data ainda está livre; cria lead
  ```

**Regras:**
- Os meses são `YYYY-MM`, de 1 a 12, iguais ou posteriores ao mês atual.
- A página pública mostra só o nome de exibição (configuração `nome_exibicao`), os meses e as datas livres, com o formulário. Nada de shows, clientes ou cidades.
- Uma data que deixou de estar livre recebe `PedidoInvalido("Essa data acabou de ser reservada. Escolha outra.")`.
- Exige `crm: editar` para criar ou desativar.

- [ ] **Step 1:** Testes:
  - um link para `['2026-12']`, com hoje = 2026-12-08, um show verde em 12/12 e um hold ativo em 20/12: 12 e 20 não saem, 08 sai e 07 não sai;
  - depois de cancelar o show (cinza), 12/12 volta;
  - um hold vencido não bloqueia;
  - `datasLivresPorToken` dá `null` para um token vencido, desativado ou inválido;
  - `pedirData` numa data livre cria a negociação lead com `dataDesejada` e origem formulário;
  - `pedirData` numa data ocupada dá `PedidoInvalido`;
  - o 6º pedido na mesma hora, com a mesma chave, é recusado como no formulário de lead;
  - meses `[]` ou 13 meses dão `PedidoInvalido`.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar o domínio, a página pública (com os cabeçalhos da Global Constraints via `headers`/metadata `robots: noindex`) e a tela interna (escolher os meses, validade, copiar link, desativar).
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `CRM: link público de datas livres`.

---

### Task 15: Busca global e atalhos de teclado (itens 16 e 17)

**Files:**
- Create: `packages/core/src/busca.ts` (ou o pacote que já importa eventos, crm e financeiro sem criar ciclo; se não houver, `apps/web/src/lib/busca.ts` chamando as listagens de cada pacote), o teste correspondente, `apps/web/src/app/(app)/buscar/page.tsx`, `apps/web/src/components/atalhos.tsx`, `apps/web/src/components/atalhos.test.ts`
- Modify: `apps/web/src/app/(app)/layout.tsx` (campo de busca no topo e o componente de atalhos), `packages/core/src/minhas-configuracoes.ts` (preferência `atalhos`), a tela de Minhas configurações (seção "Atalhos de teclado")

**Interfaces (Produces):**
```ts
export async function buscarTudo(db: Db, a: Acesso, termo: string): Promise<{ shows: { id: string; nome: string; data: string; cidade: string }[]; clientes: { id: string; nome: string }[]; lancamentos: { id: string; descricao: string; vencimento: string; valorCentavos: number }[] }>; // até 10 de cada; termo < 2 letras dá tudo vazio
export const ACOES_ATALHO = { novoLancamento: { padrao: 'n', destino: '/financeiro/novo' }, busca: { padrao: '/', destino: null }, ajuda: { padrao: '?', destino: null }, agenda: { padrao: 'a', destino: '/eventos' }, financeiro: { padrao: 'f', destino: '/financeiro' }, crm: { padrao: 'c', destino: '/crm' } } as const;
export function acaoDaTecla(tecla: string, mapa: Record<keyof typeof ACOES_ATALHO, string>, alvo: { tag: string; editavel: boolean }, mods: { ctrl: boolean; meta: boolean; alt: boolean }): keyof typeof ACOES_ATALHO | null;
```

**Regras:**
- A busca compara sem acento e sem diferença de maiúsculas: `translate(lower(x), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')` contra o termo normalizado do mesmo jeito.
- Cada seção só aparece para quem tem acesso: shows com `podeVerAgenda`, clientes com `crm: ver` (vendedor só a própria carteira), lançamentos com `financeiro: ver` e nunca para o vendedor.
- Os atalhos de ações sem acesso não fazem nada.
- Duas ações com a mesma tecla dão `PedidoInvalido("Essa tecla já está em uso por outro atalho.")`.

- [ ] **Step 1:** Testes:
  - "sao paulo" acha o show em "São Paulo";
  - "IPIRANGA" acha o lançamento "Posto Ipiranga";
  - o vendedor recebe `lancamentos: []`;
  - termo "a" devolve tudo vazio;
  - `acaoDaTecla('n', padrão, {tag:'BODY', editavel:false}, sem mods)` dá `'novoLancamento'`;
  - com `tag:'INPUT'` dá `null`;
  - com `ctrl:true` dá `null`;
  - salvar o mapa com a tecla repetida dá `PedidoInvalido`.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar. `?` abre a lista de atalhos (diálogo com Esc para fechar); `/` põe o foco na busca do topo.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `Uso geral: busca global e atalhos de teclado`.

---

### Task 16: Avisos "a configurar" no Painel (item 18)

**Files:**
- Create: `packages/financeiro/src/a-configurar.ts`, `packages/financeiro/src/a-configurar.test.ts`
- Modify: `packages/financeiro/src/index.ts`, `apps/web/src/app/(app)/page.tsx` (só o cartão "A configurar"; ver Global Constraints sobre o commit desse arquivo)

**Interfaces (Produces):**
```ts
export interface ItemAConfigurar { chave: 'inicio_controle' | 'saldos_abertura' | 'documentos' | 'pessoas' | 'avisos_celular' | 'leitura_cupom'; texto: string; href: string }
export async function itensAConfigurar(db: Db, a: Acesso, ambiente: { iaConfigurada: boolean }): Promise<ItemAConfigurar[]>; // só administrador; outros recebem []
```

**Textos exatos:**
- "Defina a data de início do controle" (`/configuracao?secao=empresa`).
- "Informe o saldo de abertura de N contas" (`/financeiro/contas`).
- "Cadastre o CNPJ e o nome nos documentos" (`/configuracao?secao=documentos`).
- "Cadastre as pessoas da equipe" (`/pessoas`).
- "Ative os avisos neste celular" (`/conta`).
- "Leitura de cupom desligada: falta a chave de IA" (`/configuracao?secao=assistente`).

Cada item some quando está feito.

- [ ] **Step 1:** Testes:
  - num banco sem configuração, o administrador recebe os 6 itens, com "Informe o saldo de abertura de 2 contas" quando há 2 contas sem saldo;
  - depois de definir a data de início e os saldos, os dois itens somem;
  - com `iaConfigurada: true`, o item de cupom não aparece;
  - um não administrador recebe `[]`.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar. O Painel chama com `iaConfigurada: Boolean(process.env.ANTHROPIC_API_KEY)`, só o booleano e nunca o valor. Commitar só o próprio trecho do `page.tsx`.
- [ ] **Step 4:** Rodar. Esperado: PASS.
- [ ] **Step 5:** Commit `Painel: avisos do que falta configurar`.

---

### Task 17: Fechamento do bloco

- [ ] **Step 1:** Rodar a suíte inteira: `npx vitest run` e `npm run typecheck`. Esperado: tudo verde.
- [ ] **Step 2:** Acrescentar o item 44 em `pendencias.md` (sem commit), com:
  - as decisões 1 a 14 deste plano, para o dono confirmar;
  - para o e-mail: criar a conta na Resend, `RESEND_API_KEY`, `EMAIL_REMETENTE` e o domínio verificado;
  - os agendamentos na Vercel: avisos diários às 8h (já previstos) e relatórios por e-mail diários às 9h;
  - NFS-e, citada no item 4 da spec como futuro: fica para um projeto próprio.
- [ ] **Step 3:** Passar no navegador pelas telas novas, com dados fictícios, em 375 px e na largura do desktop. Abrir os 3 links públicos numa aba sem login.
