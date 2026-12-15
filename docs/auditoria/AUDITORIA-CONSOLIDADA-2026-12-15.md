# Auditoria Consolidada — DJ Boss Sistema
**Data:** 2026-12-15 | **Cópia canônica:** `C:\0_Dev\DJ Boss Sistema` | **Branch:** `bloco-c-extras`
**Método:** fusão de três auditorias (12/12, 15/12) com verificação em disco nas duas cópias. Esta é a **única fonte vigente** sobre o estado do projeto; as três anteriores viram histórico.

> Fontes fundidas, já arquivadas no Desktop (não versionadas): `AUDITORIA_SISTEMA_DJBOSS.md` (0_Dev), `diagnostico-estado-atual.md` e `AUDITORIA-DIAGNOSTICA-2026-12-15.md` (ambas em `Desktop\...\docs\auditoria\`). Divergências de contagem entre elas (79 tabelas, 44/45 migrações, 75/103 testes, 389 testes) são resolvidas abaixo com os números medidos em 15/12.

---

## 1. Sumário executivo

O DJ Boss Sistema é uma aplicação **Next.js 16 (App Router) + React 19 + Drizzle ORM + Supabase (PostgreSQL + Auth)** em monorepo (9 pacotes de domínio + `apps/web`), PWA instalável, para gestão da operação artística/agência do Christian André (DJ Boss): financeiro PJ/PF, eventos/agenda, produção, CRM/funil, simulador, relatórios/DRE e assistente IA, com auditoria imutável e permissões por módulo.

| Dimensão | Status |
|----------|--------|
| Arquitetura | Modular, source-of-truth único em `@djboss/db` |
| Testes | 103 arquivos `*.test.ts`; contagem de testes passando a revalidar (ver §11) |
| Segurança | 2FA TOTP (AAL2) obrigatório, permissões por módulo, carteira por vendedor, RLS ativo em todas as tabelas (zero policies — controle 100% no servidor), auditoria imutável com PII redatado |
| PWA/Offline | Service Worker v4, manifest, fila IndexedDB em `/financeiro/novo` e `/cupom`, push VAPID |
| Publicação | **Não publicada** (item 42) — sem Supabase Pro, sem `.env.producao.local`, sem domínio |
| Integrações | Pluggy, Inter PJ, Sicredi PJ, OFX/CSV, System One, Anthropic — código pronto, chaves reais pendentes |

**Conclusão das três auditorias (unânime):** o código das Fases 0–8 está substancialmente implementado; os bloqueios são **operacionais** (publicação, chaves, parecer jurídico), não de feature básica.

### Unificação das duas cópias — o que foi feito em 15/12
Existiam duas cópias completas do mesmo repo (mesma branch `bloco-c-extras`, histórias divergentes): o **Desktop** estava 13 commits à frente (14 com o upload `d3a6cdb`) e tinha o remote `origin`; o **0_Dev** tinha 66 itens sujos/trabalho não commitado e **sem remote**.

Consolidação executada (cópia canônica = **0_Dev**, conforme decisão do dono):
1. Backup completo do Desktop em `Desktop\DJ Boss Sistema_BACKUP_2026-12-15.tar.gz` (2,8 GB, íntegro).
2. Os 66 itens do 0_Dev foram commitados (`a817df3`) — a maior parte já existia **byte a byte igual** no Desktop.
3. Merge dos 14 commits do Desktop (`e5ef399`), resolvendo 6 conflitos a favor do Desktop (Assistant, sub-nav-agrupado, abas, page, index) e mesclando `pendencias.md` manualmente (versão do Desktop + item 44 Bloco C, exclusivo do 0_Dev).
4. Branch `trabalho-sujo-0-dev` renomeada para `bloco-c-extras` (canônica no 0_Dev).

**Pendente de executar nesta frente (usuário):** push do `bloco-c-extras` consolidado para o GitHub (hoje o 0_Dev não tinha remote configurado) e, depois disso, apagar a cópia do Desktop. Até o push, a cópia do Desktop + o backup são a rede de segurança.

---

## 2. Arquitetura e stack

| Componente | Versão / Detalhe |
|------------|------------------|
| Runtime | Node ≥ 24 (ESM); ambiente local: Node v26.14.0, pnpm 12.26.0, npm 11.21.3 |
| Package Manager | **pnpm workspaces** (`apps/*`, `packages/*`) — validado pelo diagnóstico de 15/12 (`pnpm -r list` resolve os 10 pacotes). O `package.json` raiz usa scripts `vitest`/`tsc` + workspaces npm; lockfile mantido é `package-lock.json` |
| Framework | Next.js **16.4.6** (App Router, Server Actions, Turbopack) + React **19.3.0** |
| TypeScript | strict, `verbatimModuleSyntax` |
| ORM | Drizzle ORM 0.45.4 (dialeto PostgreSQL) |
| DB Driver | `postgres` 4.2.0 (Supabase transaction pooler, porta 6543) |
| Auth | Supabase Auth (`@supabase/ssr` 0.12.7) — e-mail/senha + **TOTP 2FA obrigatório (AAL2)** |
| Storage | Supabase Storage (buckets privados `comprovantes`, `producao`, `contratos`) |
| UI/CSS | Tailwind CSS 4.3.3 + CSS custom properties (tokens Mobills/Organizze/Pipedrive/Trello) |
| Testes | Vitest 5.1.2 + PGlite (Postgres em memória) |
| Deploy Target | Vercel (preview/prod) com crons; OpenNext/Cloudflare build presente (`.open-next/`, bloqueado no Windows por symlink `EPERM`) |
| PWA | SW v4 + Manifest (standalone, theme `#7a3f22`), ícones SVG + maskable |
| Push | `web-push` 3.6.7 (VAPID), cron `/api/avisos/enviar` |
| Crons (`vercel.json`) | `/api/lixeira/limpar` 06:00 BRT, `/api/bancos/sincronizar` 07:00, `/api/avisos/enviar` 08:00 — **já agendados no arquivo**; dependem só de publicar + `CRON_SECRET` |

### Estrutura do monorepo
```
C:\0_Dev\DJ Boss Sistema
├─ apps/web/                      # Next.js 16 (única aplicação)
│  ├─ src/app/                    # (app)/, entrar/, lead/, agenda/, ficha-grupo/, roteiro/, api/
│  ├─ src/components/             # UI compartilhada (+ ui/ shadcn: button, card, input, skeleton, empty-state)
│  ├─ src/lib/                    # Server-only: db, sessao, supabase/*, armazenamento, env, acao, push
│  ├─ src/proxy.ts                # Middleware: refresh sessão + guard de rota
│  └─ public/                     # PWA: sw.js, manifest, icons, offline.html, robots.txt
└─ packages/
   ├─ db/                         # schema, migrações, seed, PGlite test harness
   ├─ core/                       # AuthZ: roles, módulos, carteira, dispositivos, perfis, lixeira
   ├─ financeiro/                 # 3 caixas, lançamentos, faturas, cartões, conciliação, bancos, DRE, fluxo, orçamento, metas, adiantamentos, cupons IA, rateio, duplicados, pendências
   ├─ eventos/                    # Shows (verde/amarelo/cinza), agenda, dobras, margem, comissão, repasses, recibo PDF, .ics, System One, acerto
   ├─ producao/                   # Ficha do show (7 seções), contatos, checklist, anexos, PDF grupo (token 7d), .docx, roteiro
   ├─ crm/                        # Cliente (CNPJ), carteira, contatos, etiquetas, funil 6 etapas + holds, import planilha, simulador, proposta, contrato, parcelas, pós-venda, reativação, parcerias, metas, linha-do-tempo, mensagens
   ├─ simulador/                  # Viagem, alimentação, margem + marcador (60/50%), proposta PDF
   ├─ relatorios/                 # Diários/semanais/mensais, DRE investidor, dívidas, consórcio, export XLSX/PDF, gerador, rotina
   └─ assistente/                 # IA (Anthropic): NL → filtros confirmados, auditoria, limite 300/mês
```

### Pacotes — arquivos-chave
| Pacote | Propósito | Arquivos-Chave (`src/`) |
|--------|-----------|------------------------|
| `@djboss/db` | Schema, migrações, seed | `schema.ts`, `migrar.ts`, `seed.ts`, `teste.ts` |
| `@djboss/core` | AuthZ | `acesso.ts`, `carteira.ts`, `perfis.ts`, `gravacao-acesso.ts`, `sessao.ts`, `pessoas.ts` |
| `@djboss/financeiro` | Ledger | `lancamentos.ts`, `recorrentes.ts`, `cartoes.ts`, `conciliacao.ts`, `bancos/*.ts`, `dre.ts`, `rateio.ts`, `cupons.ts`, `importacao.ts` (inclui `splitTransacao`), `duplicados.ts`, `pendencias.ts`, `pagamento-funcionario.ts`, `repasse-artista.ts`, `imposto.ts`, `acesso.ts` |
| `@djboss/eventos` | Shows | `eventos.ts`, `repasses.ts`, `margem.ts`, `system-one.ts`, `acerto.ts`, `calendario-ics.ts`, `recibo.ts` |
| `@djboss/producao` | Ficha | `ficha.ts`, `documentos.ts`, `modelos.ts`, `roteiro.ts`, `regras.ts` |
| `@djboss/crm` | CRM | `clientes.ts`, `funil.ts` (inclui `definirProximaAtividade`), `leads.ts`, `planilha.ts`, `venda.ts`, `contrato.ts`, `comissoes.ts`, `metas-vendedor.ts`, `dobras.ts`, `linha-do-tempo.ts`, `mensagens.ts` |
| `@djboss/simulador` | Simulação | `simulacoes.ts`, `regras.ts`, `proposta-pdf.ts` |
| `@djboss/relatorios` | Relatórios | `financeiro.ts`, `comercial.ts`, `semanal.ts`, `exportacao.ts`, `gerador.ts`, `rotina.ts`, `dre-investidor.ts` |
| `@djboss/assistente` | IA | `claude.ts`, `executar.ts`, `validar.ts`, `limites.ts`, `auditoria.ts` |

---

## 3. Auth, 2FA, roles, módulos e carteiras

### 3.1 Fluxo de login (`apps/web/src/app/entrar/*`)
1. E-mail + senha via Supabase `signInWithPassword`.
2. **TOTP 2FA obrigatório (AAL2)** — verificado a cada request via `auth.mfa.getAuthenticatorAssuranceLevel()`. Primeiro login: `/entrar/configurar-2fa` (QR + secret). Seguintes: `/entrar/verificar` (6 dígitos).
3. **Registro de aparelho** (`core/src/sessao.ts`) — cookie `djb_aparelho` (httpOnly, secure, 400 dias). Admin revoga → `dispositivo.revogado_em` → próximo request vai para `/entrar?motivo=aparelho-desconectado`. Novo aparelho conhecido → alerta de e-mail.
4. "Salvar senha neste aparelho" → WebAuthn `PasswordCredential`.
5. "Esqueci minha senha" → Supabase `resetPasswordForEmail` → `/entrar/nova-senha` (mensagem idêntica exista ou não a conta).

### 3.2 Gate de acesso (`lib/sessao.ts:obterAcesso`)
Roda em todo request (RSC, cacheado): valida Supabase + DB configurados → usuário + AAL2 → `vincularContaDeLogin` (link `auth.users` → `usuario` por e-mail no 1º login) → `carregarAcesso` (`permissao_modulo` + `perfil_acesso`) → device revogado. Retorna `Acesso { usuarioId, nome, papel, ativo, niveis }`.

### 3.3 Roles e permissões
| Role | Módulos padrão | Ajustável? |
|------|----------------|------------|
| **dono** | Todos = `editar` (hardcoded) | N/A |
| **financeiro** | financeiro:editar, relatorios:ver, relatorios_financeiros:ver, assistente:ver | Sim |
| **vendedor** | crm:editar, eventos:ver, assistente:ver; **Financeiro e Relatórios Financeiros hard-blocked** | Sim, mas com bloqueio |
| **producao** | eventos:ver, producao:editar, assistente:ver | Sim |

**Bloqueio do vendedor no financeiro em 3 camadas:** (1) TypeScript (`core/src/acesso.ts:bloqueadoNoFinanceiro`) — `tem()` retorna false; (2) DB CHECK (migration 0028); (3) DB trigger `permissao_vendedor_sem_financeiro`.

**Nota de divergência — regra do vendedor (item 45, pivot multi-artista):** os pacotes do Desktop (bloco0/bloco1, commits `d5235f1`/`675dc3d`) **alinharam** a regra: vendedor **pode** acessar o financeiro **PF pessoal** (escopo), mas **nunca** relatórios financeiros/PJ. A auditoria de 12/12 descrevia o bloqueio total anterior; o estado vigente em disco é o do bloco0/bloco1 (guarda de escopo `financeiro/src/acesso.ts` + migration `0045_vendedor_financeiro_pf.sql`).

### 3.4 Carteira por vendedor
`cliente.carteira_vendedor_id` → cada vendedor vê só seus clientes; admin vê tudo e transfere com motivo obrigatório (log `transferencia_carteira`). Enforçado em `core/src/carteira.ts:filtroCarteira()`.

### 3.5 Perfis de acesso (`perfil_acesso`, migration 0028)
Admin cria perfis nomeados com base ∈ {financeiro, vendedor, producao} + JSON de níveis. Base=vendedor não pode incluir financeiro/relatorios_financeiros (CHECK + trigger). Override por usuário (`ajustarPermissao`) congela o usuário contra edições futuras do perfil.

### 3.6 Sessão e inatividade
`NEXT_PUBLIC_MINUTOS_INATIVIDADE` (default 30) → `BloqueioPorInatividade` avisa e redireciona. Override por usuário em `preferencia`.

---

## 4. Banco de dados

Números medidos em 15/12 (diagnóstico): **47 entradas** em `packages/db/migrations` (44–45 migrações SQL + `meta/`), até `0045_vendedor_financeiro_pf.sql`. A auditoria de 12/12 contou **79 tabelas, 44 migrações** (antes do pivot). Scripts prontos: `db:migrate` (`.env.local`), `db:migrate:producao` (`.env.producao.local`), `db:preparar:producao` (dono/caixas/categorias sem dados de exemplo).

### 4.1 RLS e auditoria (desenho aprovado)
- **RLS ativo em TODAS as tabelas** (cada migração termina com `ENABLE ROW LEVEL SECURITY`).
- **ZERO policies RLS** — controle 100% na camada aplicação (`executarComo(db, usuarioId, fn)` seta `app.usuario_id`). `rls.test.ts` checa que o RLS está enabled.
- **Trigger `auditar()`** em toda tabela: captura `usuario_id`, `tabela`, `registro_id`, `acao`, `antes`/`depois` JSONB **com PII redatado** (migrations 0023, 0026 — cnpj, cpf, email, whatsapp, endereço, pix, tokens, secrets, nascimento, foto).
- **Auditoria imutável** — trigger bloqueia UPDATE/DELETE/TRUNCATE em `auditoria`.
- **Hard delete bloqueado** em financeiro/eventos/produção — cancelar/desativar com motivo.
- **Soft delete universal** (`apagado_em`/`apagado_por`/`lote_lixeira`, migration 0033) + helper `vivo()`.

### 4.2 Migrações de destaque (0000–0018 base; 0019–0022 ajustes/assistente; 0023/0026 PII; 0025 pessoas; 0027 relatorios_financeiros; 0028 perfis; 0029 aparelho revogado; 0030–0032 config/início; 0033 lixeira; 0034 centro de custo/rateio; 0035 cartão limite/débito; 0036 filtro salvo tela; 0037 ajuda de custo; 0038 equipe valor; 0039–0040 base comissão; 0041 cupom IA; 0042 junção cupom; 0043 bloco C extras)
- `0044_multi_artista.sql` — schema do pivot (pessoa/evento multi-artista).
- `0045_vendedor_financeiro_pf.sql` — guarda de escopo do vendedor (só PF).

---

## 5. Fluxo de dados

```
Browser (React 19 RSC + Client Components)
├─ Rotas públicas: /entrar, /lead, /offline, /ficha-grupo/[token], /roteiro/[token], /agenda/[token], /api/avisos/enviar, /api/lixeira/limpar
├─ Middleware (proxy.ts): Supabase SSR → refresh sessão → não autenticado → /entrar
├─ Server Components/Actions: obterAcesso() → guards de módulo → db() (Drizzle + postgres-js, pool max 5)
│   ├─ escritas em executarComo (auditoria) + filtroCarteira + vivo()
│   ├─ Storage privado (signed URLs 1 min): comprovantes 5MB, producao 10MB, contratos 5MB (.docx)
│   └─ rodar() (lib/acao.ts): captura AcessoNegado/unique → {ok|erro}
└─ Client: 2FA (supabaseNavegador), SW cacheia /financeiro/novo e /cupom, fila IndexedDB (chave_offline), push VAPID, timer de inatividade
```

---

## 6. PWA / Offline

| Feature | Implementação |
|---------|---------------|
| Manifest | `app/manifest.ts` — standalone, portrait, theme `#7a3f22`, ícones SVG + maskable |
| Service Worker | `public/sw.js` (v4) — network-first p/ `/financeiro/novo` e `/cupom` com fallback cacheado; assets `/_next/static/` versionados |
| Escritas offline | `packages/financeiro/src/novo/fila.ts` — fila IndexedDB, `chave_offline` evita duplicata; `SincronizarFila` faz flush no reconnect (last-write-wins, sem resolução de conflito multi-device) |
| Push | VAPID no env; `/api/avisos/enviar` (cron) → `web-push` → SW; click navega |
| Install | Prompt nativo do browser (manifest + SW); iOS exige instalação na tela inicial |

---

## 7. Inventário de telas e rotas

75 `page.tsx` sob `apps/web/src/app/(app)`. Nenhum dado mock/placeholder detectado nas auditorias — tudo via `db()` + pacotes de domínio.

- **Painel do dia** `/` — caixas PJ/PF, a pagar/receber 7d, próximos shows, holds, pós-venda, resumo semanal. Painel personalizável por widgets (`painel-widgets.ts`, `personalizar-painel.tsx`, `acoes-painel.ts`).
- **Financeiro** (26 sub-abas, layout exige módulo financeiro; navegação agrupada por `GRUPOS_FINANCEIRO` em `abas.ts` + `sub-nav-agrupado.tsx`): visão geral, lançamentos (+ `[id]` com histórico/origem), novo (form + fila offline), cupons, reembolsos, adiantamentos, recebimentos, despesas-fixas, ajustes, fluxo, orçamento, cadastros, cartões, categorias, regras, explorar (+ export), dre, saúde, metas, bancos (Open Finance), conciliação, fechamento, pendências, pagamento-funcionario, repasse-artista. API de comprovante em `/financeiro/comprovante/[id]`.
- **Eventos**: `/eventos` (agenda), `/novo`, `/[id]` (+ recibo PDF), `/importar` (System One); públicas `/agenda/[token]` (.ics).
- **CRM**: `/crm`, `/painel`, `/funil` (kanban), `/novo`, `/[id]`, `/negociacao/[id]`, `/importar`, `/etiquetas`, `/dobras`, `/caches`, `/metas`, `/reativacao`, `/vendas`, `/simulador` (+ proposta PDF), `/contrato/[id]` (.docx).
- **Produção**: `/producao`, `/[eventoId]` (+ docx, roteiro); públicas `/ficha-grupo/[token]`, `/roteiro/[token]` (sem login, token 7d).
- **Relatórios**: `/relatorios` + shows, comercial, consórcio, dívidas, dre-investidor (+ baixar), exportar, gerador (+ baixar), mês-a-mês, previsão, semanal (+ pdf).
- **Assistente**: `/assistente` (Assistant.tsx + acoes.ts).
- **Config/usuários/conta**: `/configuracao` (+ início, modelos), `/usuarios` (+ atividade), `/conta` (+ segurança), `/cupom`, `/pessoas`, `/lixeira`.
- **Públicas**: `/lead`, `/entrar` (+ verificar, configurar-2fa, nova-senha), `/configuracao-pendente`.
- **API**: `/api/avisos/hoje`, `/api/avisos/enviar` (cron), `/api/bancos/sincronizar` (cron), `/api/lixeira/limpar` (cron), `/api/push/inscrever` — crons protegidos por `CRON_SECRET` em comparação constante (`lib/segredo-cron.ts`).

---

## 8. Integrações

| Integração | Status | Testada com real? |
|------------|--------|-------------------|
| WhatsApp | Link `wa.me` (normalização testada) | Links testados |
| Google Calendar / .ics | Assinatura .ics pessoal, sem valores | `calendario-ics.test.ts` |
| Waze | Link `waze.com/ul` | Testes em produção |
| Pluggy / Open Finance | Código completo (auth, connect token, item, contas, transações); **widget Connect ainda não está na tela** — hoje cola-se o id do item em Financeiro›Bancos | Não (pendências 15/27) |
| Inter Empresas (PJ) | mTLS real (token client_credentials, extrato paginado) | Não (16) |
| Sicredi PJ | Configurável (token Basic, extrato); caminhos são suposição | Não (17) |
| OFX / CSV | Pronto com prévia | Só arquivo fictício (30) |
| System One | Pronto (arquivo, prévia, confirmação, `pg_advisory_xact_lock`) | Trava não provada em Postgres real (26) |
| BrasilAPI CNPJ | Fetch real | Só simulado (11) |
| Anthropic (assistente + cupom) | SDK real; sem chave desliga graciosamente | Não (43) |
| Turnstile | Widget client-side no login; **validação server-side não encontrada — risco de bypass** | — |
| Push VAPID | Pronto (envio + SW) | Chaves não geradas (19) |

---

## 9. Segurança — riscos

| Área | Risco | Mitigação / estado |
|------|-------|--------------------|
| Supabase Auth (painel) | Cadastro aberto não desligado; expiração de sessão indefinida; URL de reset não configurada | Pendências de dashboard (`fases.md:141-142`) |
| Turnstile | Validação server-side (`/siteverify`) não evidenciada | Risco de bypass no login — implementar |
| 2FA | Depende de config no painel Supabase | Garantir TOTP habilitado em produção |
| RLS sem policies | Controle 100% no app server; bug no server expõe dados | Decisão de desenho (`0002_rls.sql`); robustez compensada por testes de permissão |
| CSP | `'unsafe-inline'` (styles) + `'unsafe-eval'` (dev) | Migrar para nonce (pendente) |
| Dados reais em dev | Banco dev pode conter importação real do System One (item 41) | Regra: só fictícios; confirmar e reimportar |
| Device revogado | Checado no próximo request | Aceitável |
| Fila offline | Last-write-wins sem resolução de conflito | Aceitável p/ single-user mobile |
| Vendedor/financeiro | Tripla trava (TS + CHECK + trigger) | Robusto; sincronizar `MODULOS_FINANCEIROS` ao adicionar módulos |
| E-mail (Resend) | Mencionado no item 44; env var não está no `.env.example` | Criar conta/chave quando ligar |

---

## 10. Percentuais por fase

Base: `fases.md` (Fases 0–9) + estado em disco 15/12. As auditorias de 12/12 diziam Fases 7–8 em 0%, mas o código dessas fases **já existe** (pacotes `relatorios`/`assistente` + telas) — os percentuais abaixo refletem disco, não papel.

| Fase | Nome | % código | O que falta para 100% |
|------|------|----------|------------------------|
| 0 | Plano | **100%** | — (stack, modelo de dados, fornecedor aprovados) |
| 1 | Base e acesso | **100%** | — (login 2FA, permissões, carteiras, PWA, caixas/contas/cartões) |
| 2 | Financeiro | **100%** código | Uso real: chaves Pluggy/Inter/Sicredi, validação OFX real, agendamento de sync |
| 3 | Eventos e agenda | **100%** código | Trava anti-dupla-importação provada em Postgres real (26) |
| 4 | Produção | **100%** | Textos dos riders/room/flight list são do dono (config), não código |
| 5 | CRM, contratos e simulador | **100%** código | Parecer jurídico p/ importação real (11); modelo de contrato final (10, 23) |
| 6 | Importações | **~70%** | Open Finance: widget Pluggy Connect na tela; Trello depois; testes com chaves reais |
| 7 | Relatórios e exportações | **~85%** | Rotina semanal agendada em produção; envio por e-mail (Resend, item 44); UI de revisão mensal de permissões |
| 8 | Assistente com IA | **~85%** | `ANTHROPIC_API_KEY` em produção + validação de custo (meta < R$ 0,01/cupom, limite 300/mês) |
| 9 | Pós-v1 | **0%** | WhatsApp/Instagram automáticos, banking expandido (fora da v1) |

### Extras além das fases (pivot multi-artista, item 45 — plano em `docs/planos/PLANO_AGENCIA_MULTI_ARTISTA.md`)
| Bloco | Entrega | % |
|-------|---------|---|
| bloco0 | Alinhar regra do vendedor (PF permitido, relatórios financeiros bloqueado) | 100% |
| bloco1 | Guarda de escopo no financeiro | 100% |
| bloco2 | (backend multi-artista — ver plano) | 100% |
| bloco3 | Aba Repasses de artista (`repasse-artista.ts` + tela) | 100% |
| bloco4 | Filtro de artista no DRE investidor | 100% |
| bloco5 | Imposto por regime tributário (simulador + margem) | 100% |

### Bloqueio transversal (todas as fases)
**Publicação (item 42): 0% executado** — é o que separa "código pronto" de "em uso". Sem Supabase Pro SP, `.env.producao.local`, domínio e `CRON_SECRET`, nenhuma fase está validada com dados reais.

---

## 11. Testes

| Métrica | Valor |
|---------|-------|
| Framework | Vitest 5.1.2 (`npm test` = `vitest run`); typecheck separado |
| DB de teste | PGlite — `criarBancoDeTeste` roda todas as migrações |
| Arquivos `*.test.ts` | **103** (medido 11/12); diagnóstico 15/12 contou 93 em `packages/` (diferença: escopo) |
| Testes passando | **389** citados em 09–11/12 — **não revalidados em 15/12**; a revalidação (`typecheck && test && build`) é o passo 3 da consolidação |
| Cobertura | Regras financeiras, permissões/carteira/perfis, RLS, importações, conciliação, cupom IA, assistente, CRM, eventos (.ics), produção, relatórios, simulador, lixeira |
| E2E/Playwright | Não há — recomendado para fluxos críticos (login 2FA, offline→sync, System One, cupom IA) |

---

## 12. Pendências (resumo temático)

Fonte única vigente: `pendencias.md` na raiz do 0_Dev (itens 1–46 + 44 Bloco C, mesclado em 15/12).

| Itens | Tema |
|-------|------|
| 1–7 | Regras de negócio do dono (custo fixo, shows/mês, regime, faturamento, pró-labore, reserva) |
| 8, 15, 16, 17, 27 | Agregador e chaves reais (Pluggy, Inter, Sicredi) |
| 11 | Parecer jurídico — bloqueia importação real (System One, CNPJ) |
| 19 | Push VAPID + agendamento de avisos |
| 20 | URL de reset de senha no Supabase |
| 24–26, 30 | Regras padrão de importação + trava Postgres |
| 28–29 | Agendamento de sync bancário + regras de conciliação |
| 40–41 | Fechamento Bloco A (perfis, dados, saldos, LGPD, dado real em dev) |
| 42 | **Publicação** (Supabase Pro SP, projeto, `.env.producao.local`, Vercel, domínio) |
| 43 | Bloco B (cupom IA, reembolso, adiantamento, conciliação) — chave Anthropic |
| 44 | Bloco C extras (próxima atividade, previsão ponderada, e-mail Resend, NFS-e futura) |
| 45–46 | Pivot multi-artista + resoluções do dono (10/12) |

---

## 13. Próximos passos (ordem prática)

1. **Consolidação (esta frente):** push do `bloco-c-extras` consolidado para o GitHub → apagar a cópia do Desktop (backup já existe). Revalidar `typecheck && test && build` no 0_Dev com saída registrada.
2. **Fechar P0 de produção (item 42):** criar Supabase Pro (São Paulo) + projeto `djboss-producao`; criar `apps/web/.env.producao.local`; `db:migrate:producao` + `db:preparar:producao`; Auth (signup off, TOTP, redirect URLs); deploy Vercel + envs + `CRON_SECRET` + VAPID; checar os 3 crons.
3. **Sanitizar dev (E-10/item 41):** confirmar se o banco dev tem dado real; se sim, apagar e reimportar fictícios **antes** de qualquer importação real.
4. **Smoke test de uso real:** login 2FA, criar evento, lançar receita/despesa, conciliar, gerar relatório, abrir ficha/roteiro.
5. **Turnstile server-side:** implementar verificação `/siteverify` no login (risco aberto identificado nas três auditorias).
6. **Integrações reais (P1):** Pluggy (widget Connect na tela é o gap), Inter, Sicredi, Anthropic, OFX real — só com chaves; importações reais só após parecer jurídico (11).
7. **Qualidade (P2):** Playwright nos fluxos críticos; CSP com nonce; revisão LGPD final; rotina de backup/restore do Supabase Pro.

**❌ Não fazer:** editar as duas cópias em paralelo; commitar na cópia do Desktop; deploy antes da revalidação do passo 1; importar dado real antes do parecer.

---

## 14. Histórico de erros conhecidos

| # | Sintoma | Causa / solução | Status |
|---|---------|-----------------|--------|
| E-1 | `preview_start` falhou: porta 3000 ocupada por outra sessão | Preview não assume servidor externo | Contorno: abrir no navegador; nunca subir 2ª instância na 3000 |
| E-3 | Build OpenNext/Cloudflare: `EPERM` ao criar symlinks no Windows | Falta Developer Mode | Pendente (Developer Mode/WSL/CI) |
| E-4 | Falso positivo em teste de CPF (regex casava UUID) | Regex sem 2 dígitos finais | Corrigido e validado |
| E-5 | Confusão DJ Boss Sistema × Crypto Intelligence (contexto entre sessões) | Nomenclatura | Risco recorrente — sempre declarar qual dos projetos |
| E-7 | Tela Pluggy sem chaves: aviso "chaves faltando", janela nunca testada | `PLUGGY_CLIENT_ID/SECRET` ausentes | Parcial (15/27 abertos) |
| E-8 | Prévia System One com erro (3 de 82 linhas) | Dados de origem incompletos | Regras item 25; importação real bloqueada pelo parecer |
| E-10 | Possível dado real no banco de dev | Importação em dev | **Verificar** (pendente) |

---

## 15. Arquivos-chave

| Preocupação | Arquivo |
|-------------|---------|
| Workspace raiz & scripts | `package.json`, `pnpm-workspace.yaml` |
| Next.js config (CSP) | `apps/web/next.config.ts` |
| DB schema (source of truth) | `packages/db/src/schema.ts` |
| Migrações | `packages/db/migrations/0000_base.sql` → `0045_vendedor_financeiro_pf.sql` |
| Runner / seed / harness | `packages/db/src/migrar.ts`, `seed.ts`, `teste.ts` |
| AuthZ core | `packages/core/src/acesso.ts` |
| Gate de sessão | `apps/web/src/lib/sessao.ts` |
| Middleware | `apps/web/src/proxy.ts` |
| DB clientserver | `apps/web/src/lib/db.ts` |
| Auditoria PII | `packages/db/migrations/0023_auditoria_redacao_pii.sql`, `0026_*.sql` |
| Vendedor financeiro | `0028_perfis_acesso.sql` + `0045_vendedor_financeiro_pf.sql` |
| Pivot multi-artista | `docs/planos/PLANO_AGENCIA_MULTI_ARTISTA.md`, `packages/db/migrations/0044_multi_artista.sql` |
| Publicação | `docs/produto/publicacao.md` (item 42) |
| Pendências (fonte única) | `pendencias.md` |

---

## Conclusão

O DJ Boss Sistema está **funcionalmente avançado e travado por administração, não por código**: Fases 0–5 completas, 6 em ~70%, 7–8 em ~85%, pivot multi-artista (blocos 0–5) implementado. Em 15/12 as duas cópias foram unificadas no `C:\0_Dev` (backup do Desktop preservado). O que falta é **publicar** (item 42), **credenciar integrações** e **liberar juridicamente** as importações reais — nessa ordem.
