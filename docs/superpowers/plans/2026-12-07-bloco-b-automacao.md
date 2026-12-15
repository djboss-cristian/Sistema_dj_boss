# Bloco B (Automação) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar as seções 4.5 a 4.7 e 6 da fase "Pronto para uso real". São elas:
- foto do comprovante lida por IA, com a lista "Para confirmar";
- junção automática sem duplicidade, que se desfaz com um toque;
- reembolso e adiantamento;
- gerador de relatórios, DRE para investidor e relatório semanal em PDF.

**Architecture:** As regras ficam nos pacotes de domínio (`@djboss/financeiro`, `@djboss/relatorios`), como funções `(db, acesso, ...)` testadas com PGlite. A chamada à IA fica isolada em `@djboss/assistente`, atrás de uma interface `LeitorCupom` que os testes substituem por um falso. As telas são server components do Next 16 com server actions. Os PDFs usam `pdf-lib` e as planilhas usam `exceljs`, que já são dependências. Uma única migração aditiva (0041) cria as tabelas e colunas novas.

**Tech Stack:** Next.js 16, Drizzle + Postgres (Supabase), Vitest + PGlite, `@anthropic-ai/sdk` (saída estruturada com zod), pdf-lib, exceljs, web-push e IndexedDB (fila offline do cupom).

**Spec:** `fase-pronto-para-uso-real.md`, seções 4.5, 4.6, 4.7 e 6. Para as regras herdadas, ver também `pendencias.md`, itens 38 a 41.

## Global Constraints

- **Valores e datas:**
  - dinheiro sempre em centavos (inteiro), percentual em pontos-base (10000 = 100%);
  - datas `YYYY-MM-DD`, no fuso de São Paulo (`hojeEmSaoPaulo()`).
- **Migração:** aditiva, `packages/db/migrations/0041_bloco_b_automacao.sql`, registrada em `meta/_journal.json` e terminando com o bloco de RLS igual ao da 0040. Nada é apagado nem renomeado.
- **Dados:** testes e seed só com dados fictícios.
- **Segredos:**
  - nenhum segredo em código ou arquivo do projeto;
  - a IA usa `ANTHROPIC_API_KEY` do ambiente. Sem ela, a leitura fica desligada e o cupom vai para "Para confirmar" para preenchimento à mão.
- **Acesso:**
  - o vendedor nunca vê o Financeiro (`bloqueadoNoFinanceiro`);
  - toda função de domínio começa com `exigir(...)`.
- **Modelo da IA do cupom:**
  - vem da configuração `cupom_modelo`, padrão `claude-haiku-5-5`;
  - **nunca** troca sozinho por outro modelo: se a chamada falhar, não há segunda tentativa com outro modelo;
  - não usa `ANTHROPIC_MODEL`.
- **Limite e repetição:**
  - limite mensal de leituras: configuração `cupom_limite_mensal`, padrão 300;
  - foto repetida (mesmo `hashOriginal`) não é lida de novo.
- **Foto:** reduzida no aparelho para no máximo 1280 px no lado maior, JPEG com qualidade 0,7, antes de enviar e de ler.
- **Confirmação:** nada do cupom entra no Financeiro sem o ok de quem tem `financeiro: editar`.
- **Textos de interface:** em português do Brasil, frase normal (sem caixa alta), com o mesmo vocabulário em toda a tela. Exemplos: "Para confirmar", "Confirmar", "Descartar", "Desfazer junção", "A reembolsar", "Reembolsar", "Acertar adiantamento".
- **Commits:**
  - com caminhos explícitos, mensagem em português e o rodapé `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`;
  - nunca entram: `pendencias.md`, `docs/`, `.superpowers/`, `AGENTS.md`, `.claude/`, `rascunhos/`, `estrutura.txt`, `decisoes-bloco-a.md` e `apps/web/src/app/(app)/page.tsx` (exceto na Task 12, que só acrescenta o botão; antes de commitar, conferir o diff com `git diff` e não incluir mudanças alheias).
- **Comandos:**
  - em Bash, antes de npm: `export PATH="$PATH:/c/Program Files/nodejs"`;
  - testes com `npx vitest run <arquivo>` e typecheck com `npm run typecheck`.

## Decisões tomadas neste plano (o dono confirma no fim; vão para `pendencias.md` na Task 13)

1. **Reembolso:**
   - "Pago por <pessoa>" deixa a despesa como **prevista** (a pagar), com `pagoPorPessoaId`. Ela entra no DRE pela competência, mas só sai do caixa quando o reembolso é pago.
   - Não existe lançamento extra, então não há contagem dupla.
2. **Adiantamento:**
   - é um registro próprio; o dinheiro entregue não é despesa;
   - os gastos feitos com ele são despesas pagas em dinheiro (`adiantamentoId`, sem conta);
   - o acerto registra a devolução ("a devolver") ou o complemento ("a completar").
   - Os movimentos do banco do adiantamento e do acerto são conciliados com o adiantamento, não com lançamentos.
3. **Junção automática:**
   - **Critério:** mesmo valor exato, data a no máximo 3 dias, mesma conta ou cartão (quando conhecido) e exatamente um candidato.
   - **Dúvida:** dois ou mais candidatos, ou valor diferente em até 5% com a mesma data ±3 dias.
   - **Pix de cachê:** quita a receita prevista de mesmo valor com vencimento a no máximo 10 dias, se houver só uma.
4. **Cupom com itens de várias categorias:**
   - vira um lançamento por categoria, ligados pelo `cupomId`;
   - a foto fica anexada ao primeiro;
   - ao juntar com um lançamento que já existe (vindo da fatura ou do banco), ele é dividido nas mesmas categorias, mantendo o total.
5. **Centro de custo sugerido:** o show não cancelado com data a no máximo 2 dias da data do cupom. Se houver mais de um, ou nenhum, não sugere.
6. **DRE para investidor:**
   - **Deduções:** os lançamentos de comissão da agência (`origemEvento = 'comissao'`) mais as categorias cujo nome contém "Imposto".
   - **Resultado financeiro:** os ajustes de juros e multa mais as categorias listadas em `dre_categorias_financeiras` (padrão: "Juros", "Tarifas bancárias", "IOF").
   - Sem depreciação.
   - O resultado final é igual ao do DRE atual.
7. **Desfazer junção de cupom:**
   - o lançamento existente volta ao estado anterior e os criados na divisão vão para a lixeira;
   - o cupom volta para "Para confirmar" com "não juntar".

## Review Focus

- **Cupom ilegível ou que não é cupom:** a IA devolve valor nulo. O cupom fica em "Para confirmar" com os campos vazios e a mensagem "Não consegui ler o valor. Preencha à mão." Nunca vira lançamento com valor zero. Teste na Task 2.
- **Mesma foto enviada duas vezes** (offline e depois online, ou por duas pessoas): devolve o cupom existente, não cobra outra leitura e não cria um segundo item na lista. Teste na Task 2.
- **Fatura importada depois de um cupom com 3 categorias:** a compra da fatura (valor total) junta com o grupo do cupom, cuja soma é igual ao total, e não cria um lançamento novo. Teste na Task 4.
- **Desfazer duas vezes, ou desfazer depois de editar o lançamento:** o segundo desfazer não faz nada e avisa "Essa junção já foi desfeita.". Desfazer depois de uma edição restaura só os campos que a junção mudou. Teste na Task 4.
- **Semana sem nenhum show ou lançamento:** o PDF semanal sai com uma página e textos de vazio ("Nenhum show nesta semana."), sem quebrar. Teste na Task 12.

---

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `packages/db/migrations/0041_bloco_b_automacao.sql`, `packages/db/src/schema.ts` | tabelas `cupom`, `juncao`, `adiantamento`; colunas novas em `lancamento` e `transacao_bancaria` |
| `packages/financeiro/src/cupons.ts` (+ `.test.ts`) | registrar, interpretar, listar, descartar e confirmar cupom |
| `packages/assistente/src/cupom-ia.ts` (+ `.test.ts`) | leitor de cupom com Claude (saída estruturada) |
| `packages/financeiro/src/juncao.ts` (+ `.test.ts`) | candidatos, junção automática, dúvidas, desfazer |
| `packages/financeiro/src/reembolsos.ts` (+ `.test.ts`) | "a reembolsar" por pessoa e pagamento do reembolso |
| `packages/financeiro/src/adiantamentos.ts` (+ `.test.ts`) | adiantamento, gastos, saldo, acerto |
| `packages/relatorios/src/gerador.ts` (+ `.test.ts`) | os 9 relatórios do gerador como `Tabela` |
| `packages/relatorios/src/dre-investidor.ts` (+ `.test.ts`) | DRE de apresentação, comparações, planilha com fórmulas |
| `packages/relatorios/src/semanal.ts` (+ `.test.ts`) | dados e PDF de 1 página do relatório semanal |
| `apps/web/src/lib/push.ts` | enviar push a usuários (extraído da rotina de avisos) |
| `apps/web/src/app/(app)/cupom/*` | enviar cupom (câmera, redução, fila offline) |
| `apps/web/src/app/(app)/financeiro/cupons/*` | "Para confirmar" e tela de confirmação |
| `apps/web/src/app/(app)/financeiro/conciliacao/*` | seções "Dúvidas" e "Juntados sozinhos" |
| `apps/web/src/app/(app)/financeiro/reembolsos/*`, `.../adiantamentos/*` | telas de reembolso e adiantamento |
| `apps/web/src/app/(app)/relatorios/{gerador,dre-investidor,semanal}/*` | telas e rotas de download |

---

### Task 1: Migração 0041 e schema

**Files:**
- Create: `packages/db/migrations/0041_bloco_b_automacao.sql`
- Modify: `packages/db/migrations/meta/_journal.json`, `packages/db/src/schema.ts`
- Test: `packages/db/src/bloco-b.test.ts`

**Interfaces:**
- Produces (schema Drizzle, nomes exatos):
  - **`situacaoCupomEnum`** = `pgEnum('situacao_cupom', ['para_confirmar', 'confirmado', 'descartado'])`.
  - **`cupom`:**
    - identificação: `id`, `caminho` (text, not null, unique);
    - repetição: `hashOriginal` (text, unique, **nulo depois de descartado**), `chaveOffline` (text unique);
    - estado: `situacao` (default `para_confirmar`);
    - leitura: `leitura` (jsonb, nulo quando não lido), `lidoEm` (timestamptz), `modelo` (text), `tokensUsados` (int, default 0), `erroLeitura` (text);
    - junção: `naoJuntar` (bool, default false);
    - autoria: `enviadoPor` → usuario (not null), `criadoEm`, `confirmadoPor`, `confirmadoEm`.
  - **`juncao`:**
    - `id`;
    - `tipo` (text check in `('transacao','pix_cache','cupom')`);
    - `transacaoId` → transacao_bancaria (nulo); `cupomId` → cupom (nulo);
    - `lancamentoIds` (`uuid[]` not null); `criadosIds` (`uuid[]` not null, default `{}`);
    - `estadoAnterior` (jsonb not null);
    - `automatica` (bool not null);
    - `criadoEm`, `criadoPor` (nulo quando automática), `desfeitaEm`, `desfeitaPor`.
  - **`adiantamento`:**
    - quem e de onde: `id`, `pessoaId` → pessoa (not null), `caixaId` (not null), `contaId` (not null);
    - o adiantamento: `valorCentavos` (> 0), `data`, `descricao`;
    - destino: `eventoId` (nulo), `centroCustoId` (nulo), com check de não ter os dois;
    - acerto: `acertoTipo` (text check in `('devolucao','complemento')`, nulo), `acertoValorCentavos` (nulo, ≥ 0), `acertoData`, `acertoContaId`, `acertadoEm`;
    - autoria e lixeira: `criadoPor`, `criadoEm`, `apagadoEm`, `apagadoPor`, `loteLixeira`.
  - **`lancamento`** ganha `cupomId` → cupom, `pagoPorPessoaId` → pessoa e `adiantamentoId` → adiantamento (todas nulas), com estes checks:
    - `lancamento_pago_por`: `pago_por_pessoa_id is null or (tipo = 'despesa' and cartao_id is null)`;
    - `lancamento_adiantamento`: `adiantamento_id is null or (tipo = 'despesa' and forma_pagamento = 'dinheiro' and conta_id is null)`.
  - **`transacaoBancaria`** ganha `adiantamentoId` → adiantamento (nulo).

- [ ] **Step 1: Write the failing test** `bloco-b.test.ts` (usa `criarBancoDeTeste`). Ele deve provar que:
  - inserir dois `cupom` com o mesmo `hashOriginal` falha;
  - dois com `hashOriginal = null` passam;
  - uma despesa com `adiantamentoId` e `contaId` preenchidos falha no check `lancamento_adiantamento`;
  - uma receita com `pagoPorPessoaId` falha no check `lancamento_pago_por`;
  - RLS está ligada em `cupom`, `juncao` e `adiantamento`. Usar o mesmo padrão de `rls.test.ts`.
- [ ] **Step 2:** `npx vitest run packages/db/src/bloco-b.test.ts`. Esperado: FAIL, porque as tabelas não existem.
- [ ] **Step 3:** Escrever a migração SQL à mão, no estilo da 0040 (`--> statement-breakpoint` entre comandos e o bloco de RLS no final). Depois, o schema Drizzle e a entrada no `_journal.json`.
- [ ] **Step 4:** Rodar o teste e depois `npx vitest run packages/db`. Esperado: PASS.
- [ ] **Step 5:** Commit `Bloco B: tabelas de cupom, junção e adiantamento`.

---

### Task 2: Cupom no domínio, com registro, leitura e limite

**Files:**
- Create: `packages/financeiro/src/cupons.ts`, `packages/financeiro/src/cupons.test.ts`
- Modify: `packages/financeiro/src/index.ts` (exportar), `packages/financeiro/src/configuracao.ts` (itens `cupom_modelo`, `cupom_limite_mensal` e `dre_categorias_financeiras` na seção do Financeiro, no padrão dos itens existentes)

**Interfaces:**
- Produces:
  ```ts
  export interface ItemLido { descricao: string; valorCentavos: number }
  export interface LeituraCupom {
    valorTotalCentavos: number | null; data: string | null; estabelecimento: string | null;
    formaPagamento: 'cartao_credito' | 'cartao_debito' | 'pix' | 'dinheiro' | null;
    finalCartao: string | null; itens: ItemLido[];
  }
  export type LeitorCupom = (foto: { bytes: Uint8Array; tipoMime: string }, modelo: string) =>
    Promise<{ leitura: LeituraCupom; tokens: number }>;
  export const esquemaLeituraCupom: z.ZodType<LeituraCupom>; // valida a saída da IA (final com 4 dígitos, valores inteiros > 0, data válida)
  export function podeEnviarCupom(a: Acesso): boolean; // financeiro:editar ou producao:editar
  export async function registrarCupom(db: Db, a: Acesso, d: {
    caminho: string; hashOriginal: string; chaveOffline: string; foto: { bytes: Uint8Array; tipoMime: string };
    leitor: LeitorCupom | null; hoje?: string;
  }): Promise<{ cupomId: string; repetido: boolean; lido: boolean; aviso: string | null }>;
  export interface SugestaoCupom {
    cupomId: string; caminho: string; enviadoPorNome: string; criadoEm: string; erroLeitura: string | null;
    valorTotalCentavos: number | null; data: string | null; estabelecimento: string | null;
    formaPagamento: FormaPagamento | null; cartaoId: string | null; contaId: string | null; caixaId: string | null;
    grupos: { categoriaId: string | null; descricao: string; valorCentavos: number }[];
    eventoSugeridoId: string | null;
  }
  export async function listarParaConfirmar(db: Db, a: Acesso): Promise<SugestaoCupom[]>;
  export async function sugestaoDoCupom(db: Db, a: Acesso, cupomId: string): Promise<SugestaoCupom>;
  export async function descartarCupom(db: Db, a: Acesso, cupomId: string): Promise<{ caminho: string }>;
  export async function usoDoMes(db: Db, a: Acesso, hoje?: string): Promise<{ leituras: number; limite: number; tokens: number }>;
  ```
- Consumes: `sugerirCategoria` (`sugestao.ts`) para categorizar cada item; `lerConfiguracao`.

**Regras de `registrarCupom`:**
- **Acesso:** exige `podeEnviarCupom`.
- **Foto repetida:** se o `hashOriginal` ou a `chaveOffline` já existe, devolve `{repetido: true}` sem ler.
- **Quando não lê:** sem leitor, ou com o limite do mês atingido (contar os cupons com `lidoEm` no mês), grava sem leitura. O `aviso` é `"Leitura automática desligada: preencha à mão."` ou `"Limite de leituras do mês atingido: preencha à mão."`.
- **Erro do leitor ou saída inválida:** grava `erroLeitura = "Não foi possível ler a foto: preencha à mão."`. Não tenta outro modelo.
- **Valor nulo:** `erroLeitura = "Não consegui ler o valor. Preencha à mão."`.
- **Leitura ok:** grava `lidoEm`, `modelo` e `tokensUsados`.

**Regras de `sugestaoDoCupom`:**
- **Cartão:** `finalCartao` vira o cartão ativo com `ultimosDigitos` igual (só se houver um).
- **Conta:** `pix` ou `cartao_debito` vira a conta ativa do caixa PJ, se houver exatamente uma.
- **Agrupamento:** os itens são agrupados pela categoria sugerida, somando os valores.
- **Sem itens:** um grupo único com o total.
- **Itens que não fecham:** se a soma dos itens ≠ total, a diferença entra num grupo "Outros itens" sem categoria.
- **Show sugerido:** pela regra 5 das decisões.

- [ ] **Step 1: Write the failing tests** em `cupons.test.ts`, com um leitor falso:
  - `'lê o cupom e deixa para confirmar'`: `situacao === 'para_confirmar'`, `tokensUsados > 0`, `lido === true`;
  - `'foto repetida não é lida de novo'`: o leitor falso é chamado 1 vez em 2 envios com o mesmo hash, e o segundo devolve `repetido: true` e o mesmo `cupomId`;
  - `'produção envia, mas não vê a lista'`: um usuário com papel `producao` e `producao:editar` consegue `registrarCupom`, e `listarParaConfirmar` lança erro de acesso;
  - `'limite do mês'`: com `cupom_limite_mensal = 1`, o segundo cupom (outro hash) não chama o leitor e traz o aviso do limite;
  - `'valor ilegível'`: com o leitor devolvendo `valorTotalCentavos: null`, vem o `erroLeitura` exato acima;
  - `'falha do leitor não troca de modelo'`: o leitor lança erro, é chamado 1 vez e com o `modelo` igual a `'claude-haiku-5-5'`;
  - `'sugestão separa itens por categoria e acha o cartão'`: itens "GASOLINA COMUM" 20000 e "SALGADO" 1500 com total 21500 e `finalCartao` de um cartão fictício geram 2 grupos com categorias diferentes e o `cartaoId` certo;
  - `'descartar libera o hash'`: depois de descartar, o mesmo hash é lido de novo.
- [ ] **Step 2:** `npx vitest run packages/financeiro/src/cupons.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `cupons.ts` com as regras acima.
- [ ] **Step 4:** Rodar os testes. Esperado: PASS. Depois, `npm run typecheck`.
- [ ] **Step 5:** Commit `Cupom: registro, leitura e sugestão`.

---

### Task 3: Leitor de cupom com Claude

**Files:**
- Create: `packages/assistente/src/cupom-ia.ts`, `packages/assistente/src/cupom-ia.test.ts`
- Modify: `packages/assistente/src/index.ts`, `packages/assistente/package.json` (dependência `@djboss/financeiro`, se ainda não houver)

**Interfaces:**
- Consumes: `LeitorCupom`, `esquemaLeituraCupom` (Task 2).
- Produces: `export function criarLeitorCupom(o?: { env?: Record<string, string | undefined> }): LeitorCupom | null`. Devolve null sem `ANTHROPIC_API_KEY`.

**Como chamar a IA:**
- A chamada usa `messages.create` com:
  - `model` = o `modelo` recebido;
  - `max_tokens: 1024`;
  - a imagem em base64 num bloco `image`;
  - saída estruturada com `zodOutputFormat(esquemaLeituraCupom)`, no mesmo padrão de `claude.ts`.
- O prompt de sistema, em português, pede:
  - os valores em centavos;
  - a data no formato AAAA-MM-DD;
  - a forma de pagamento entre as opções;
  - os 4 últimos dígitos do cartão, se aparecerem;
  - e diz para **não inventar**: o que não estiver legível vem nulo.
- `tokens` = `usage.input_tokens + usage.output_tokens`.
- Nada de log com a imagem nem com o texto lido.
- Antes de escrever a chamada, conferir a API atual do SDK na skill `claude-api` (`typescript/`), em vez de confiar na memória.

- [ ] **Step 1:** Escrever os testes:
  - `criarLeitorCupom({ env: {} })` devolve `null`;
  - com um cliente falso injetado (exportar `criarLeitorCupomCom(cliente)` para teste), o leitor manda `model: 'claude-haiku-5-5'` e um bloco `image` com `media_type: 'image/jpeg'`, e devolve a leitura e os tokens somados;
  - uma resposta fora do esquema lança erro.
- [ ] **Step 2:** Rodar `npx vitest run packages/assistente/src/cupom-ia.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar os testes. Esperado: PASS.
- [ ] **Step 5:** Commit `Cupom: leitor com Claude (modelo fixo, sem troca automática)`.

---

### Task 4: Junção sem duplicidade

**Files:**
- Create: `packages/financeiro/src/juncao.ts`, `packages/financeiro/src/juncao.test.ts`
- Modify: `packages/financeiro/src/importacao.ts` (chamar `juntarTransacoesSozinho` no fim de `importarTransacoes`), `packages/financeiro/src/index.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface Candidato { lancamentoIds: string[]; descricao: string; valorCentavos: number; data: string; cupomId: string | null }
  export async function candidatosParaTransacao(db: Db, transacaoId: string): Promise<{ exatos: Candidato[]; parecidos: Candidato[] }>;
  export async function candidatosParaCupom(db: Db, d: { valorCentavos: number; data: string; cartaoId: string | null; contaId: string | null; ignorarCupomId?: string }): Promise<{ exatos: Candidato[]; parecidos: Candidato[] }>;
  export async function juntarTransacoesSozinho(db: Db, transacaoIds: string[]): Promise<number>; // quantas juntou
  export async function juntarTransacao(db: Db, a: Acesso, transacaoId: string, lancamentoIds: string[]): Promise<string>; // juncaoId (manual)
  export interface Duvida { transacaoId: string; descricao: string; valorCentavos: number; data: string; candidatos: Candidato[] }
  export async function duvidas(db: Db, a: Acesso, o: { escopo: Escopo; de: string; ate: string }): Promise<Duvida[]>;
  export async function juntadosRecentes(db: Db, a: Acesso, o: { escopo: Escopo; desde: string }): Promise<{ juncaoId: string; tipo: string; descricao: string; valorCentavos: number; criadoEm: string; automatica: boolean }[]>;
  export async function desfazerJuncao(db: Db, a: Acesso, juncaoId: string): Promise<void>;
  ```

**Regras (decisão 3):**
- **Candidatos exatos:** lançamentos não cancelados, não apagados e sem transação ligada, com o mesmo valor absoluto e a mesma conta ou cartão. As datas comparadas são:
  - `dataPagamento` (pago);
  - `dataCompra` (cartão);
  - `vencimento` (previsto).

  A diferença é de no máximo 3 dias. Os lançamentos com o mesmo `cupomId` contam como **um candidato**, com a soma dos valores.
- **Parecidos:** a mesma janela de datas, com o valor diferente em até 5%.
- **Junção automática:** só quando há exatamente um exato e nenhum outro. Ela:
  - liga `transacaoBancaria.lancamentoId` (ao primeiro do grupo) e muda `classe = 'conciliada'`;
  - se o lançamento estava previsto e a transação é da conta, marca como pago na data da transação;
  - grava uma `juncao` com o `estadoAnterior` (status, dataPagamento e contaId de cada lançamento, e a classe e o lancamentoId da transação).
- **Pix de cachê** (crédito sem cartão): candidatos são as receitas **previstas**, de mesmo valor, com vencimento a no máximo 10 dias, sem `repasseId`. A junção usa o tipo `pix_cache` e marca o lançamento como pago (`contaId` da transação).
- **Desfazer:**
  - restaura o `estadoAnterior` campo a campo;
  - manda para a lixeira (soft delete, como a lixeira existente) os `criadosIds`;
  - se tiver `cupomId`, devolve o cupom para `para_confirmar` com `naoJuntar = true`;
  - marca `desfeitaEm`;
  - se a junção já foi desfeita, lança `"Essa junção já foi desfeita."`.

- [ ] **Step 1: Write the failing tests**:
  - `'transação com um par exato junta sozinha'`: um lançamento de despesa pago de 15000 e uma transação −15000 um dia depois, mesma conta. Esperado: `juntarTransacoesSozinho` devolve 1, a transação fica `conciliada` e a conciliação não lista nenhum dos dois.
  - `'dois candidatos viram dúvida'`: dois lançamentos de 15000. Esperado: nada é juntado e `duvidas` traz 1 item com 2 candidatos.
  - `'valor diferente vira dúvida'`: 15000 contra 15400. Esperado: o lançamento aparece em `parecidos` e não é juntado.
  - `'pix de cachê quita a parcela prevista'`: uma receita prevista de 500000 com vencimento em 3 dias e um crédito de 500000. Esperado: a receita fica paga na data do crédito e **nenhum lançamento novo** é criado (a contagem de lançamentos não muda).
  - `'fatura depois de cupom com 3 categorias'`: 3 lançamentos de cartão com o mesmo `cupomId`, somando 21500, e uma transação de cartão de −21500. Esperado: junta e nenhum lançamento novo é criado.
  - `'desfazer restaura e não repete'`: depois de desfazer, a transação volta para `pendente` sem lançamento e o lançamento volta a previsto; desfazer de novo lança o erro exato.
  - `'importar chama a junção'`: `importarTransacoes` com um par exato termina com a transação conciliada.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar `juncao.ts` e a chamada em `importarTransacoes`.
- [ ] **Step 4:** Rodar `npx vitest run packages/financeiro`. Esperado: PASS, sem quebrar `conciliacao.test.ts`.
- [ ] **Step 5:** Commit `Sem duplicidade: junção automática, dúvidas e desfazer`.

---

### Task 5: Confirmar cupom

**Files:**
- Modify: `packages/financeiro/src/cupons.ts`, `packages/financeiro/src/cupons.test.ts`

**Interfaces:**
- Consumes: `candidatosParaCupom` e a tabela `juncao` (Task 4); `criarLancamento` e `registrarAnexo` (`lancamentos.ts`).
- Produces:
  ```ts
  export interface ConfirmacaoCupom {
    data: string; descricao: string; caixaId: string; formaPagamento: FormaPagamento;
    contaId: string | null; cartaoId: string | null; eventoId: string | null; centroCustoId: string | null;
    pagoPorPessoaId: string | null;
    grupos: { categoriaId: string; valorCentavos: number }[];
    juntarCom: string[] | null; // lancamentoIds de um candidato; null = lançar separado
  }
  export async function confirmarCupom(db: Db, a: Acesso, cupomId: string, c: ConfirmacaoCupom): Promise<{ lancamentoIds: string[]; juncaoId: string | null }>;
  ```

**Regras:**
- Exige `financeiro:editar`. O cupom precisa estar `para_confirmar`.
- **Sem `juntarCom`:**
  - cria um lançamento por grupo, numa transação, com `cupomId` e a descrição `"<descricao> · <nome da categoria>"` (com um grupo só, apenas a descrição);
  - o status é pago na data, exceto: no cartão, compra com fatura; com `pagoPorPessoaId`, previsto (a reembolsar, Task 7);
  - anexa a foto ao primeiro.
- **Com `juntarCom`:**
  - o primeiro lançamento existente recebe a categoria do primeiro grupo e o valor dele;
  - os demais grupos viram lançamentos novos com a mesma conta, cartão, fatura, status e datas do existente;
  - grava uma `juncao` do tipo `cupom` com o `estadoAnterior` e os `criadosIds`;
  - a soma dos grupos tem que ser igual ao valor juntado, senão dá o erro `"A soma das categorias tem que fechar com o valor do lançamento."`.
- Marca o cupom como `confirmado`.

- [ ] **Step 1:** Escrever os testes:
  - `'confirma separado em 2 categorias'`: 2 lançamentos com o mesmo `cupomId`, soma igual ao total e anexo no primeiro;
  - `'junta com lançamento da fatura e divide'`: um lançamento de cartão de 21500 já existe e o cupom traz os grupos 20000 e 1500. Esperado: o total de lançamentos ativos daquele cartão continua somando 21500 e há 2 lançamentos;
  - `'soma que não fecha dá erro'`;
  - `'desfazer a junção do cupom devolve para confirmar'`: o cupom fica `para_confirmar` com `naoJuntar` e o lançamento original volta ao valor de 21500.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar os testes. Esperado: PASS.
- [ ] **Step 5:** Commit `Cupom: confirmação, separada ou juntando com o lançamento existente`.

---

### Task 6: Telas do cupom (enviar, para confirmar, confirmar) e push

**Files:**
- Create:
  - `apps/web/src/lib/push.ts`;
  - `apps/web/src/app/(app)/cupom/page.tsx`, `apps/web/src/app/(app)/cupom/enviar-cupom.tsx` (client), `apps/web/src/app/(app)/cupom/fila-cupons.ts` (client, IndexedDB), `apps/web/src/app/(app)/cupom/acoes.ts`;
  - `apps/web/src/app/(app)/financeiro/cupons/page.tsx`, `apps/web/src/app/(app)/financeiro/cupons/[id]/page.tsx`, `apps/web/src/app/(app)/financeiro/cupons/[id]/formulario.tsx`, `apps/web/src/app/(app)/financeiro/cupons/acoes.ts`.
- Modify:
  - `apps/web/src/app/api/avisos/enviar/route.ts` (passa a usar `lib/push.ts`);
  - `apps/web/src/components/menu.tsx` (item "Enviar cupom" para quem `podeEnviarCupom`);
  - `apps/web/src/app/(app)/financeiro/abas.ts` (aba "Para confirmar" com contagem);
  - `apps/web/public/sw.js`, se precisar abrir `/financeiro/cupons/<id>` ao tocar na notificação.

**Interfaces:**
- Consumes: Tasks 2, 3 e 5; `enviarComprovante` e `linkDoComprovante` (`lib/armazenamento.ts`, bucket `comprovantes`, caminho `cupons/<uuid>.jpg`).
- Produces: `export async function enviarPushPara(db: Db, usuarioIds: string[], aviso: Aviso): Promise<number>`. Respeita as preferências e o silêncio, igual à rotina. Sem as chaves VAPID, devolve 0 sem erro.

**Comportamento:**
- **`/cupom`:**
  - `<input type="file" accept="image/*" capture="environment">`;
  - no aparelho, reduz com canvas para 1280 px e JPEG 0,7, e calcula o SHA-256 do arquivo **original** com `crypto.subtle` (`hashOriginal`) e uma `chaveOffline` (`crypto.randomUUID()`);
  - **sem internet:** guarda `{blob, hashOriginal, chaveOffline, usuarioId}` no IndexedDB (`djb_fila_cupons_v1`) e mostra "Guardado no aparelho. Envia sozinho quando a internet voltar.";
  - **com internet:** envia, inclusive a fila no evento `online` e ao abrir a página.
- **Ação de envio:**
  - grava o arquivo e chama `registrarCupom` com `criarLeitorCupom()`;
  - se o cupom foi lido, manda push para todos os usuários com `financeiro:editar`: título `"Cupom de R$ 287,40 lido. Confirmar?"` (valor formatado), corpo com o estabelecimento e `url: /financeiro/cupons/<id>`;
  - responde a quem enviou: `"Cupom enviado. O financeiro confirma."`, ou o `aviso` do registro.
- **`/financeiro/cupons`:** lista "Para confirmar" com foto em miniatura, valor, estabelecimento, quem enviou e quando.
- **`/financeiro/cupons/[id]`:**
  - foto ao lado do formulário preenchido pela sugestão, com campos editáveis e grupos de categoria somando o total;
  - quando há candidatos (`candidatosParaCupom`, a não ser com `naoJuntar`), o bloco "Já existe um lançamento parecido" oferece "Juntar com este" ou "Lançar separado";
  - botões "Confirmar" e "Descartar". Descartar apaga o arquivo do armazenamento.

- [ ] **Step 1:** Implementar `lib/push.ts` extraindo o laço de envio de `api/avisos/enviar/route.ts`, sem mudar o comportamento da rotina. Rodar `npx vitest run apps/web` e `npm run typecheck`.
- [ ] **Step 2:** Implementar as telas e as ações.
- [ ] **Step 3:** Verificação no navegador interno, com o servidor de desenvolvimento e uma imagem fictícia de cupom gerada localmente (sem IA: sem a chave, conferir o caminho "preencha à mão"):
  - enviar;
  - ver em "Para confirmar";
  - confirmar em 2 categorias;
  - ver os lançamentos;
  - enviar a mesma foto de novo e ver que não duplica;
  - em modo offline (DevTools), guardar e reenviar.
  - Como usuário de Produção: enviar funciona e `/financeiro/cupons` é bloqueado.
- [ ] **Step 4:** Commit `Cupom: envio pelo celular, fila offline, para confirmar e aviso push`.

---

### Task 7: Reembolso ("Pago por")

**Files:**
- Create: `packages/financeiro/src/reembolsos.ts`, `packages/financeiro/src/reembolsos.test.ts`, `apps/web/src/app/(app)/financeiro/reembolsos/page.tsx`, `apps/web/src/app/(app)/financeiro/reembolsos/acoes.ts`
- Modify:
  - `packages/financeiro/src/lancamentos.ts`: `esquemaLancamento` aceita `pagoPorPessoaId` e, quando ele vem preenchido, força `status = 'previsto'` e `contaId = null`;
  - `apps/web/src/app/(app)/financeiro/novo/formulario-lancamento.tsx`: campo "Pago por", que lista as pessoas e fica vazio por padrão;
  - `apps/web/src/app/(app)/financeiro/abas.ts`;
  - `packages/financeiro/src/index.ts`.

**Interfaces:**
- Produces:
  ```ts
  export interface AReembolsar { pessoaId: string; nome: string; totalCentavos: number; lancamentos: { id: string; descricao: string; valorCentavos: number; data: string }[] }
  export async function aReembolsar(db: Db, a: Acesso, escopo: Escopo): Promise<AReembolsar[]>;
  export async function reembolsar(db: Db, a: Acesso, d: { lancamentoIds: string[]; data: string; contaId: string; formaPagamento: FormaPagamento }): Promise<void>;
  ```
- **Regras de `reembolsar`:** marca cada lançamento como pago na data e na conta. Todos precisam ser da mesma pessoa e estar previstos, senão dá o erro `"Escolha despesas da mesma pessoa que ainda não foram reembolsadas."`.

- [ ] **Step 1:** Escrever os testes:
  - `'pago por gera a reembolsar e não sai do caixa'`: depois de criar uma despesa de 5000 paga por uma pessoa fictícia, o `saldosPorCaixa` não muda, o `custoMensal` sobe 5000 e `aReembolsar` lista a pessoa com 5000;
  - `'reembolsar quita e baixa o saldo'`: o saldo cai 5000 e a lista fica vazia;
  - `'receita com pago por é recusada'`;
  - `'vendedor não vê'`: `aReembolsar` lança erro de acesso.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar o domínio e as telas. A página "A reembolsar" mostra os cartões por pessoa, a lista, a seleção e o botão "Reembolsar".
- [ ] **Step 4:** Rodar os testes. Esperado: PASS. Conferir o campo no navegador.
- [ ] **Step 5:** Commit `Reembolso: "Pago por" gera "A reembolsar"`.

---

### Task 8: Adiantamento de viagem

**Files:**
- Create: `packages/financeiro/src/adiantamentos.ts`, `packages/financeiro/src/adiantamentos.test.ts`, `apps/web/src/app/(app)/financeiro/adiantamentos/page.tsx`, `apps/web/src/app/(app)/financeiro/adiantamentos/[id]/page.tsx`, `apps/web/src/app/(app)/financeiro/adiantamentos/acoes.ts`
- Modify: `packages/financeiro/src/juncao.ts` (candidatos de adiantamento), `packages/financeiro/src/conciliacao.ts`, `packages/financeiro/src/index.ts`, `apps/web/src/app/(app)/financeiro/abas.ts`

**Interfaces:**
- Produces:
  ```ts
  export async function criarAdiantamento(db: Db, a: Acesso, d: { pessoaId: string; caixaId: string; contaId: string; valorCentavos: number; data: string; descricao: string; eventoId?: string | null; centroCustoId?: string | null }): Promise<string>;
  export async function lancarGastoDoAdiantamento(db: Db, a: Acesso, adiantamentoId: string, d: { descricao: string; categoriaId: string; valorCentavos: number; data: string }): Promise<string>;
  export interface SituacaoAdiantamento { id: string; pessoaNome: string; valorCentavos: number; gastoCentavos: number; saldoCentavos: number; situacao: 'a_devolver' | 'a_completar' | 'zerado'; acertado: boolean }
  export async function situacaoDoAdiantamento(db: Db, a: Acesso, id: string): Promise<SituacaoAdiantamento>;
  export async function listarAdiantamentos(db: Db, a: Acesso, escopo: Escopo): Promise<SituacaoAdiantamento[]>;
  export async function acertarAdiantamento(db: Db, a: Acesso, id: string, d: { data: string; contaId: string }): Promise<void>;
  ```

**Regras:**
- **Gasto do adiantamento:** é uma despesa paga em dinheiro, sem conta, com `adiantamentoId`. O caixa, o show e o centro de custo vêm do adiantamento.
- **Saldo:** `valor − soma dos gastos`. Positivo é "a devolver"; negativo é "a completar".
- **Acerto:**
  - grava `acertoTipo` e o valor absoluto;
  - depois do acerto, novos gastos são recusados com `"Esse adiantamento já foi acertado."`.
- **Conciliação:**
  - um débito igual ao valor do adiantamento, na mesma conta, a no máximo 3 dias, liga `transacaoBancaria.adiantamentoId`;
  - o mesmo vale para a devolução (crédito) e o complemento (débito);
  - essas transações não aparecem como "movimento sem lançamento".

- [ ] **Step 1:** Escrever os testes:
  - `'gastos abatem e sobra a devolver'`: adiantamento de 180000 e gastos de 131000. Esperado: saldo 49000, `a_devolver`;
  - `'gastos passam e falta completar'`: saldo −20000, `a_completar`;
  - `'o adiantamento não é despesa'`: `custoMensal` conta só os gastos;
  - `'acertado não aceita gasto'`;
  - `'débito do banco concilia com o adiantamento'`.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar o domínio e as telas:
  - a lista mostra cada adiantamento com o saldo e a etiqueta "a devolver" ou "a completar";
  - o detalhe tem os gastos, o botão "Lançar gasto" e o botão "Acertar adiantamento".
- [ ] **Step 4:** Rodar `npx vitest run packages/financeiro`. Esperado: PASS.
- [ ] **Step 5:** Commit `Adiantamento de viagem: gastos, saldo e acerto`.

---

### Task 9: Conciliação mostra dúvidas e junções

**Files:**
- Modify: `apps/web/src/app/(app)/financeiro/conciliacao/page.tsx`, `apps/web/src/app/(app)/financeiro/bancos/acoes.ts`

**Interfaces:**
- Consumes: `duvidas`, `juntadosRecentes`, `juntarTransacao` e `desfazerJuncao` (Task 4).

**Comportamento:**
- **"Dúvidas"** (no topo): cada movimento aparece com os candidatos e as opções "Juntar com este" e "Não é nenhum destes". A segunda opção não marca a transação como `ignorada`: ela só a deixa em "movimento sem lançamento", onde segue o fluxo de lançar que já existe.
- **"Juntados sozinhos"** (últimos 30 dias): data, descrição, valor e o botão "Desfazer junção".
- Quem só tem `financeiro:ver` vê as seções, mas sem os botões.

- [ ] **Step 1:** Implementar.
- [ ] **Step 2:** Verificação no navegador, com dados fictícios: importar um OFX fictício com um par exato e outro com dois candidatos. Depois, ver as duas seções e desfazer uma junção.
- [ ] **Step 3:** `npm run typecheck` e commit `Conciliação: dúvidas e junções com desfazer`.

---

### Task 10: Gerador de relatórios

**Files:**
- Create: `packages/relatorios/src/gerador.ts`, `packages/relatorios/src/gerador.test.ts`, `apps/web/src/app/(app)/relatorios/gerador/page.tsx`, `apps/web/src/app/(app)/relatorios/gerador/baixar/route.ts`
- Modify: `packages/relatorios/src/index.ts`, `apps/web/src/app/(app)/relatorios/abas.ts` (aba "Gerador", depois de "Resumo do período")

**Interfaces:**
- Consumes: `Tabela`, `paraPdf`, `paraXlsx` (`arquivos.ts`); `relatorioDoPeriodo`, `dre`, `relatorioComercial`, `relatorioDeShows` e as comissões que já existem.
- Produces:
  ```ts
  export const RELATORIOS_GERADOR = ['extrato', 'balanco', 'gastos_categoria', 'gastos_centro', 'dre', 'vendas', 'funil', 'shows_cidade_contratante', 'comissoes'] as const;
  export type RelatorioGerador = (typeof RELATORIOS_GERADOR)[number];
  export const NOMES_GERADOR: Record<RelatorioGerador, string>; // "Extrato real", "Balanço do período", "Gastos por categoria", "Gastos por centro de custo", "DRE", "Vendas", "Funil e conversão", "Shows por cidade e por contratante", "Comissões"
  export function podeGerar(a: Acesso, r: RelatorioGerador): boolean; // os 5 primeiros: podeVerRelatorioFinanceiro; os outros: relatorios:ver (+ crm:ver para vendas/funil/comissões)
  export async function gerarRelatorio(db: Db, a: Acesso, d: { relatorio: RelatorioGerador; escopo: Escopo; de: string; ate: string }): Promise<Tabela[]>;
  ```

**Conteúdo de cada relatório (colunas):**
- **Extrato real:** só pagos e recebidos, por data de pagamento. Colunas: data, descrição, categoria, conta/cartão, entrada, saída e saldo acumulado.
- **Balanço do período:** saldo inicial, entradas, saídas, saldo final por caixa e o que ficou previsto em aberto.
- **Gastos por categoria** e **por centro de custo:** nome, total, % do total e quantidade. Nos centros, os shows contam como centro.
- **DRE:** as linhas de `dre()`.
- **Vendas:** data de fechamento, show, contratante, vendedor, valor e comissão.
- **Funil e conversão:** etapa, quantidade, valor e conversão para a próxima etapa (bp).
- **Shows por cidade e por contratante:** duas tabelas, com quantidade, total e ticket médio.
- **Comissões:** vendedor, shows, base e comissão, seguindo `pendencias.md` 40 (base artística por padrão).
- Período vazio gera as tabelas com zero linhas.

**Tela:**
- escolha do tipo (só os permitidos), do período e do caixa;
- botão "Ver prévia", que mostra as tabelas (no máximo 200 linhas, com o aviso "Prévia com as primeiras 200 linhas.");
- botões "Baixar PDF" e "Baixar planilha". A rota de download usa `paraPdf` (uma por tabela, juntando as páginas) ou `paraXlsx`.

- [ ] **Step 1:** Escrever os testes:
  - um teste por relatório com dados fictícios, conferindo os totais (exemplo: no balanço, saldo final = inicial + entradas − saídas);
  - `'vendedor não gera relatório financeiro'`: `podeGerar(vendedor, 'extrato') === false` e `gerarRelatorio` lança erro;
  - `'extrato não traz previstos'`.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar o domínio, a tela e a rota.
- [ ] **Step 4:** Rodar os testes. Esperado: PASS. Baixar um PDF e uma planilha no navegador e abrir os dois.
- [ ] **Step 5:** Commit `Relatórios: gerador com prévia, PDF e planilha`.

---

### Task 11: DRE para investidor

**Files:**
- Create: `packages/relatorios/src/dre-investidor.ts`, `packages/relatorios/src/dre-investidor.test.ts`, `apps/web/src/app/(app)/relatorios/dre-investidor/page.tsx`, `apps/web/src/app/(app)/relatorios/dre-investidor/baixar/route.ts`
- Modify: `packages/relatorios/src/index.ts`, `apps/web/src/app/(app)/relatorios/abas.ts` (aba "DRE para investidor", só para quem tem `podeVerRelatorioFinanceiro`)

**Interfaces:**
- Produces:
  ```ts
  export interface ColunaDreInvestidor { rotulo: string; receitaBruta: number; deducoes: number; receitaLiquida: number; custos: number; margemBruta: number; margemBrutaBp: number | null; despesasOperacionais: number; ebitda: number; margemEbitdaBp: number | null; resultadoFinanceiro: number; resultado: number }
  export function montarDreInvestidor(rotulo: string, agrupado: { linha: 'receita' | 'deducao' | 'custo' | 'despesa' | 'financeiro'; total: number }[]): ColunaDreInvestidor;
  export async function dreInvestidor(db: Db, a: Acesso, d: { escopo: Escopo; ate: string }): Promise<{ meses: ColunaDreInvestidor[]; esteAno: ColunaDreInvestidor; anoPassado: ColunaDreInvestidor }>;
  export async function planilhaDreInvestidor(r: Awaited<ReturnType<typeof dreInvestidor>>): Promise<Uint8Array>;
  export async function pdfDreInvestidor(r: Awaited<ReturnType<typeof dreInvestidor>>, geradoEm: string): Promise<Uint8Array>;
  ```

**Regras (decisão 6):**
- `meses` são os 12 meses até `ate`.
- `esteAno` vai de janeiro até `ate`; `anoPassado` é o mesmo intervalo do ano anterior.
- **Planilha:** as linhas de subtotal (receita líquida, margem bruta, EBITDA e resultado) são **fórmulas** (`{ formula: 'B2-B3' }` do exceljs) sobre as linhas de cima, numa aba "12 meses" e numa aba "Este ano × ano passado".

- [ ] **Step 1:** Escrever os testes:
  - `montarDreInvestidor` com receita 1000000, dedução 100000, custo 300000, despesa 200000 e financeiro 20000 dá:
    - receita líquida 900000;
    - margem bruta 600000 (6667 bp sobre a receita líquida);
    - EBITDA 400000;
    - resultado 380000;
  - `'resultado igual ao DRE atual'`: com dados fictícios, `esteAno.resultado === dre(...).resultadoCentavos` no mesmo intervalo;
  - `'planilha tem fórmula'`: ao ler o xlsx gerado com exceljs, a célula do EBITDA tem `formula` definida.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar o domínio, a tela (tabela de 12 meses e comparação anual) e o download em PDF ou planilha.
- [ ] **Step 4:** Rodar os testes. Esperado: PASS.
- [ ] **Step 5:** Commit `Relatórios: DRE para investidor (12 meses, ano × ano, planilha com fórmulas)`.

---

### Task 12: Relatório semanal em PDF de 1 página

**Files:**
- Create: `packages/relatorios/src/semanal.ts`, `packages/relatorios/src/semanal.test.ts`, `apps/web/src/app/(app)/relatorios/semanal/page.tsx`, `apps/web/src/app/(app)/relatorios/semanal/pdf/route.ts`
- Modify: `packages/relatorios/src/index.ts`, `apps/web/src/app/(app)/relatorios/abas.ts` (aba "Semanal"), `apps/web/src/app/(app)/page.tsx` (botão "Baixar PDF" no resumo semanal; só acrescentar o botão, ver as Global Constraints)

**Interfaces:**
- Consumes: `resumoSemanal` (`rotina.ts`), `relatorioDoPeriodo`, `listarEventos` e os gastos e a equipe do show (`@djboss/eventos`).
- Produces:
  ```ts
  export interface RelatorioSemanal {
    semana: Intervalo;
    numeros: { totalCentavos: number; comissaoAgenciaCentavos: number; despesasCentavos: number; resultadoCentavos: number };
    shows: { nome: string; data: string; totalCentavos: number; ajudaCentavos: number; cacheCentavos: number; comissaoCentavos: number; despesasCentavos: number; resultadoCentavos: number }[];
    viagem: { ajudaCentavos: number; viagemCentavos: number; sobraCentavos: number }; // "ajuda 1.800 × viagem 1.310 = sobrou 490"
    equipe: { nome: string; valorCentavos: number }[];
    maioresDespesas: { categoria: string; estaSemanaCentavos: number; semanaAnteriorCentavos: number }[]; // até 5
    proximaSemana: { shows: { nome: string; data: string; cidade: string }[]; contasAPagarCentavos: number; quarta: { data: string; esperadoCentavos: number } | null };
  }
  export async function relatorioSemanal(db: Db, a: Acesso, d: { referencia: string; escopo: Escopo }): Promise<RelatorioSemanal>; // semana de segunda a domingo que contém a referência
  export async function pdfSemanal(r: RelatorioSemanal, geradoEm: string): Promise<Uint8Array>; // sempre 1 página A4 retrato
  export function textoViagem(v: RelatorioSemanal['viagem']): string; // "Ajuda R$ 1.800,00 × viagem R$ 1.310,00 = sobrou R$ 490,00" (ou "faltou")
  ```

**Regras:**
- O relatório exige `podeVerRelatorioFinanceiro`.
- O PDF corta as listas longas e mostra "+N" para caber em 1 página: no máximo 8 shows, 8 pessoas da equipe e 5 categorias.
- Textos de vazio:
  - "Nenhum show nesta semana.";
  - "Nenhuma despesa nesta semana.";
  - "Nenhum show na próxima semana.".

- [ ] **Step 1:** Escrever os testes:
  - `textoViagem({ajudaCentavos: 180000, viagemCentavos: 131000, sobraCentavos: 49000})` devolve exatamente `"Ajuda R$ 1.800,00 × viagem R$ 1.310,00 = sobrou R$ 490,00"`;
  - `'semana vazia gera 1 página'`: ao carregar o PDF com pdf-lib, `getPageCount() === 1`;
  - `'20 shows ainda cabem em 1 página'`: 1 página;
  - `'números da semana batem'`: com dados fictícios, resultado = total − comissão − despesas.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar o domínio, a tela (prévia em HTML com escolha da semana) e a rota do PDF. Acrescentar o botão no Painel.
- [ ] **Step 4:** Rodar os testes. Esperado: PASS. Baixar o PDF no navegador e conferir que tem 1 página.
- [ ] **Step 5:** Commit `Relatórios: semanal em PDF de 1 página`.

---

### Task 13: Fechamento do bloco

- [ ] **Step 1:** Rodar a suíte inteira: `npx vitest run` e `npm run typecheck`. Esperado: tudo verde.
- [ ] **Step 2:** Acrescentar o item 43 em `pendencias.md` (sem commit), com:
  - as decisões 1 a 7 deste plano, para o dono confirmar;
  - a chave `ANTHROPIC_API_KEY` na produção, que liga a leitura;
  - o custo real por cupom, a conferir no uso do mês (Configurações): a meta é menos de R$ 0,01;
  - a lista de categorias financeiras do DRE;
  - o pedido de ampliar o limite mensal de 300, se for preciso.
- [ ] **Step 3:** Passar no navegador pelas telas novas, com dados fictícios, nos temas claro e escuro e em 375 px.
