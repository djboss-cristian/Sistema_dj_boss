# MASTER HANDOFF — DJ Boss Sistema

- **Versão do documento:** 1.0 (unificado)
- **Gerado em:** 2026-12-15 (unificação dos handoffs)
- **Pasta canônica:** `C:\0_Dev\DJ Boss Sistema`
- **Branch git:** `bloco-c-extras` (sem remote configurado nesta cópia)
- **Sessão/plataforma de origem:** Claude Code (desktop), tarefa de organização em `C:\0_Dev`

> **Nota de origem:** Fonte única encontrada — `# HANDOFF CONSOLIDADO — DJ BOSS SIS.md` (Área de Trabalho, 2026-12-10), que consolida 3 sessões (2026-12-09/10). Este canônico a **adota como base**; o original integral está em `C:\0_Dev\_quarentena_handoffs\2026-12-15\DJ Boss Sistema\`. `docs/registro-sessao-2026-12-10.md` e `docs/arquivo/REGISTRO_SESSAO.md` são logs de sessão e **permanecem** em `docs/` (não são handoffs formais).

---

## 1. Identificação

- **Nome do projeto:** DJ Boss Sistema — sistema de gestão da operação artística de DJ Boss (financeiro, CRM, shows/agenda, produção, relatórios, assistente).
- **Package name declarado:** `dj-boss` (raiz, workspaces `apps/*` e `packages/*`); web `@djboss/web` (`apps/web`).
- **Stack:** Next.js 16 + React 19 + Tailwind 4 + Supabase/PostgreSQL + Drizzle; Vitest para testes. Valores em centavos (inteiros) ou decimal exato — nunca float; fuso `America/Sao_Paulo`; moeda `BRL`; idioma `pt-BR`.

## 2. Estado atual (síntese da fonte, 2026-12-10)

- **Build/testes (2026-12-09):** `npm run typecheck` (raiz + `@djboss/web`) aprovado; `npm run build` aprovado; `npm run test` com **103 arquivos / 1.110 testes passando** (após corrigir regex de CPF e `criarEstorno` em duplicados).
- **Ambiente local:** servidor em `http://localhost:3000` (HTTP 200); banco de dev via Postgres/Supabase local com migrations/seed fictícios; `.env.local` ignorado no git.
- **Árvore de trabalho:** grande volume local não commitado na branch `bloco-c-extras` (financeiro, assistente, fechamento/pendências, UI components, docs de planos). Commits de contexto citados: `9ce79e9`, `2055ef5`, `e89964a`, `1f26593`, `96008ae`.
- **Arquivos de referência obrigatórios ao retomar:** `CLAUDE.md`, `fases.md`, `pendencias.md`, `publicacao.md` (este último hoje em `docs/produto/publicacao.md`).

## 3. Decisões registradas

- Reaproveitar a instância já ativa na porta 3000 (não derrubar/subir segunda instância; não usar `preview_start` às cegas).
- Correção da regex de CPF em `packages/producao/src/listas-pessoas.test.ts` para `/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/`.
- **Sem push/deploy/publicação sem autorização explícita** do dono e sem resolver bloqueios de `pendencias.md`/`publicacao.md`.
- Dados de desenvolvimento **somente fictícios**; dados reais só com parecer jurídico (importação System One / consulta CNPJ BrasilAPI).

## 4. Falhas conhecidas — NÃO repetir ([FALHA] da fonte)

| Falha | Causa | Regra/contorno |
|---|---|---|
| `preview_start` bloqueado (porta 3000 ocupada, PID externo) | Servidor de outra sessão já em `LISTENING` | Confirmar HTTP 200 e abrir no navegador padrão; não encerrar PID alheio sem cuidado |
| Deploy Cloudflare Pages (OpenNext) `EPERM` de symlink no Windows | Build cria symlinks; Windows sem Developer Mode | Developer Mode / WSL / CI (GitHub Actions); não insistir no Windows sem resolver |
| Chaves reais ausentes (VAPID, Pluggy, Inter, Sicredi, Turnstile, Anthropic como placeholders) | Credenciais do dono não fornecidas | Preencher somente com autorização (itens 15–19, 27–28 de `pendencias.md`) |
| Parecer jurídico pendente (System One real / BrasilAPI) | Pendência regulatória | Manter dados fictícios até liberação (item 11) |
| Infra de produção inexistente (`.env.producao.local`, Supabase Pro SP, domínio, cron `/api/*`) | Não provisionado | Configurar conforme `publicacao.md` (item 42) |
| Concorrência Postgres (System One) não comprovada | PGlite sequencial ≠ Postgres real | Validar em instância real (item 26) |
| Regras padrão não confirmadas pelo dono | Provisórias | Confirmar itens 24, 25, 34, 40, 41, 43 de `pendencias.md` |
| Possível dado real no banco de dev | Amostra importada | Verificar, limpar e reimportar só fictícios (item 41) |
| (.contexto) Falhas do projeto Crypto citadas na fonte — modelo duplicado `CryptoMindEntryModel` e `pip install -e .` | Definição SQLAlchemy duplicada / `pyproject` flat sem `packages` | **Fora do escopo deste projeto** — registrado apenas como contexto histórico da sessão; tratar no Crypto |

## 5. Pendências e próximos passos (ordem da fonte)

1. Ler `CLAUDE.md`/`fases.md`/`pendencias.md`/`publicacao.md`; confirmar a instância da porta 3000; rodar `npm run typecheck && npm run test` para confirmar base verde.
2. Alinhar com o dono a ordem de execução no `bloco-c-extras` frente ao volume local acumulado.
3. Resolver build/deploy: Developer Mode ou WSL/CI → validar `npm run build` + OpenNext.
4. Produção: Supabase Pro (SP) + `apps/web/.env.producao.local` → `db:migrate:producao`/`db:preparar:producao`; preencher chaves reais; agendar rotinas.
5. Confirmar regras padrão; sanitizar dados de dev; deploy **somente após autorização explícita**.

## 6. Conflitos resolvidos e fontes

- **DJ-1:** o único handoff formal estava **fora** da pasta canônica (Área de Trabalho). Adotado como base deste canônico sem alteração de conteúdo; original em quarentena (ver §7). Nenhum outro handoff divergente do DJ Boss foi encontrado em `C:\0_Dev`.

## 7. Fontes unificadas → quarentena

| Fonte original | Data | Tamanho | Hash SHA-256 (12) |
|---|---|---|---|
| `C:\Users\Cristian\Desktop\# HANDOFF CONSOLIDADO — DJ BOSS SIS.md` | 2026-12-10 19:24 | 13.606 | `4c77feaa8788` |

Destino: `C:\0_Dev\_quarentena_handoffs\2026-12-15\DJ Boss Sistema\<nome>__<origem>\`.

## 8. Histórico deste handoff

| Versão | Data | Origem | Observação |
|---|---|---|---|
| 1.0 | 2026-12-15 | Unificação (Fase 2 de handoffs) | Base: consolidado de 3 sessões (2026-12-09/10); original na quarentena |
