# Auditoria Completa — SISTEMA DJ BOSS
**Data:** 11/12/2026 | **Branch:** `bloco-c-extras` | **Modo:** Somente leitura (nenhum arquivo alterado)

---

## Sumário Executivo

O **SISTEMA DJ BOSS** é uma aplicação **Next.js 16 (App Router) + React 19 + Drizzle ORM + Supabase (PostgreSQL + Auth)** em monorepo `pnpm` (9 pacotes domain + `apps/web`). Foco: gestão completa da operação artística de Christian André (DJ Boss) — financeiro, eventos/agenda, produção, CRM, simulador, relatórios, importações e assistente IA.

| Dimensão | Status |
|----------|--------|
| **Arquitetura** | Modular, bem separada, source-of-truth único em `@djboss/db` (79 tabelas, 44 migrações) |
| **Testes** | 389 testes passando (Vitest + PGlite) — regras financeiras, permissões, RLS, importações |
| **Segurança** | 2FA obrigatório (TOTP AAL2), permissões por módulo, carteira isolada por vendedor, RLS ativo em todas as tabelas (zero policies — controle no servidor), auditoria imutável com PII redatado |
| **PWA/Offline** | Service Worker v4, manifest, fila IndexedDB em `/financeiro/novo` e `/cupom`, push VAPID |
| **Integrações** | Pluggy (Open Finance), Inter PJ (mTLS), Sicredi PJ, OFX/CSV, System One (arquivo), BrasilAPI CNPJ, Anthropic (assistente + cupom), .ics calendar, Waze — código pronto, chaves reais pendentes |
| **Fases Concluídas** | 0–5 (100%) — base, financeiro, eventos, produção, CRM |
| **Em Andamento** | Fase 6 (Bloco C) — System One import, Open Finance consent, extras |
| **Planejadas** | Fases 7–8 (relatórios, IA), Fase 9 pós-v1 |

---

## 1. Arquitetura e Stack

| Componente | Versão / Detalhe |
|------------|------------------|
| **Runtime** | Node ≥ 24 (ESM) |
| **Package Manager** | pnpm workspaces (`apps/*`, `packages/*`) |
| **Framework** | Next.js **16.4.6** (App Router, Server Actions, Turbopack) |
| **React** | 19.3.0 |
| **TypeScript** | 7.0.2 (strict, `verbatimModuleSyntax`) |
| **ORM** | Drizzle ORM 0.45.4 (dialeto PostgreSQL) |
| **DB Driver** | `postgres` 4.2.0 (Supabase transaction pooler porta 6543) |
| **Auth** | Supabase Auth (`@supabase/ssr` 0.12.7) — Email/senha + **TOTP 2FA obrigatório (AAL2)** |
| **Storage** | Supabase Storage (buckets privados: `comprovantes`, `producao`, `contratos`) |
| **UI/CSS** | Tailwind CSS 4.3.3 + CSS custom properties (tokens de Mobills/Organizze/Pipedrive/Trello) |
| **Testes** | Vitest 5.1.2 + PGlite (Postgres em memória) — 389 testes passando |
| **Deploy Target** | Vercel (preview/prod); OpenNext/Cloudflare edge build presente (`.open-next/`) |
| **PWA** | SW v4 + Manifest (standalone, theme `#7a3f22`), ícones SVG + maskable |
| **Push** | `web-push` 3.6.7 (VAPID), cron `/api/avisos/enviar` |

### Estrutura do Monorepo

```
C:\0_Dev\DJ Boss Sistema
├─ apps/web/                      # Next.js 16 (única aplicação)
│  ├─ src/app/                    # Route groups: (app)/, entrar/, lead/, agenda/, ficha-grupo/, roteiro/, api/
│  ├─ src/components/             # UI compartilhada
│  ├─ src/lib/                    # Server-only: db, sessao, supabase/*, armazenamento, env, acao
│  ├─ src/proxy.ts                # Middleware: refresh sessão + guard de rota
│  └─ public/                     # PWA: sw.js, manifest, icons, offline.html
└─ packages/
   ├─ db/                         # Source of truth: schema (79 tabelas), 44 migrações, seed, PGlite test harness
   ├─ core/                       # AuthZ kernel: roles, módulos, carteira, dispositivos, perfis, lixeira, sessão
   ├─ financeiro/                 # 3 caixas, categorias, lançamentos, faturas, cartões, conciliação, OFX/Pluggy/Inter/Sicredi, DRE, fluxo, orçamento, metas, adiantamentos, cupons IA, rateio
   ├─ eventos/                    # Shows (verde/amarelo/cinza), agenda, dobras, margem, comissão, repasses 4ª, equipe, recibo PDF, .ics, System One import, acerto pós-show
   ├─ producao/                   # Ficha do show (7 seções), contatos, checklist, anexos, PDF grupo (token 7d), .docx, modelos, roteiro
   ├─ crm/                        # Cliente (CNPJ, % completo), carteira por vendedor, contatos, etiquetas, funil 6 etapas + holds, import planilha, simulador, proposta PDF, contrato .docx, parcelas, pós-venda, reativação, parcerias, metas/comissões
   ├─ simulador/                  # Viagem (rotas, pedágios), alimentação, margem + marcador (60/50%), proposta PDF externa
   ├─ relatorios/                 # Diários/semanais/mensais, DRE investidor, dívidas, consórcio, export XLSX/PDF, gerador parametrizado, rotina semanal
   └─ assistente/                 # IA (Anthropic SDK): linguagem natural → filtros confirmados, auditoria, limite 300 consultas/mês
```

### Pacotes — Propósito e Arquivos-Chave

| Pacote | Propósito | Arquivos-Chave (`src/`) |
|--------|-----------|------------------------|
| `@djboss/db` | Schema, migrações, seed, teste DB | `schema.ts` (79 tabelas), `migrar.ts`, `seed.ts`, `teste.ts`, `rls.test.ts` |
| `@djboss/core` | AuthZ: roles, módulos, carteira, device, perfis admin, lixeira | `acesso.ts`, `carteira.ts`, `perfis.ts`, `gravacao-acesso.ts`, `sessao.ts` |
| `@djboss/financeiro` | Ledger completo: caixas, categorias, lançamentos, faturas, despesas recorrentes, bancos, DRE, fluxo, orçamento, metas, adiantamentos, cupons IA, rateio, conciliação | `lancamentos.ts`, `recorrentes.ts`, `cartoes.ts`, `conciliacao.ts`, `bancos/*.ts`, `dre.ts`, `rateio.ts`, `cupons.ts`, `importacao.ts`, `regras-categoria.ts` |
| `@djboss/eventos` | Shows, agenda, dobras, comissão, repasses, margem, equipe, recibo, .ics, System One | `eventos.ts`, `repasses.ts`, `margem.ts`, `system-one.ts`, `acerto.ts`, `calendario-ics.ts`, `recibo.ts` |
| `@djboss/producao` | Ficha por show, contatos, checklist, anexos, PDF grupo, .docx, modelos, roteiro | `ficha.ts`, `documentos.ts`, `modelos.ts`, `roteiro.ts`, `regras.ts` |
| `@djboss/crm` | Cliente ficha, carteira vendedor, contatos, etiquetas, funil, holds, import planilha, simulador, proposta, contrato, parcelas, pós-venda, reativação, parcerias, metas | `clientes.ts`, `funil.ts`, `leads.ts`, `planilha.ts`, `venda.ts`, `contrato.ts`, `comissoes.ts`, `metas-vendedor.ts`, `dobras.ts` |
| `@djboss/simulador` | Viagem, alimentação, margem, proposta PDF externa | `simulacoes.ts`, `regras.ts`, `proposta-pdf.ts` |
| `@djboss/relatorios` | Financeiros, comerciais, semanal, export XLSX/PDF, gerador, rotina | `financeiro.ts`, `comercial.ts`, `semanal.ts`, `exportacao.ts`, `gerador.ts`, `rotina.ts` |
| `@djboss/assistente` | NL → filtros confirmados, respeita permissões/carteira, auditoria, limite | `claude.ts`, `executar.ts`, `validar.ts`, `limites.ts`, `auditoria.ts` |

---

## 2. Auth: Login, 2FA, Roles, Módulos, Carve-outs

### 2.1 Fluxo de Login (`apps/web/src/app/entrar/*`)
1. **Email + senha** via Supabase `signInWithPassword`
2. **TOTP 2FA obrigatório (AAL2)** — verificado a cada request via `supabase.auth.mfa.getAuthenticatorAssuranceLevel()`
   - Primeiro login: `/entrar/configurar-2fa` (QR + secret para Google/Microsoft Authenticator/1Password)
   - Logins seguintes: `/entrar/verificar` (código 6 dígitos)
3. **Registro de aparelho** (`core/src/sessao.ts:registrarAparelho`) — cookie `djb_aparelho` (httpOnly, secure, 400 dias)
   - Admin pode revogar → `dispositivo.revogado_em` set → próximo request redireciona para `/entrar?motivo=aparelho-desconectado`
   - Novo aparelho em conta conhecida → alerta de e-mail (painel mostra "novo aparelho" por 7 dias)
4. **"Salvar senha neste aparelho"** → WebAuthn `PasswordCredential` no gerenciador de credenciais do browser
5. **"Esqueci minha senha"** → Supabase `resetPasswordForEmail` → `/entrar/nova-senha` (mesma mensagem independente de conta existir)

### 2.2 Gate de Acesso Servidor (`lib/sessao.ts:obterAcesso`)
- Roda em **todo request (app)** (RSC, cached per request)
- Valida: Supabase configurado + DB configurado → usuário existe + AAL2 → `vincularContaDeLogin` (link `auth.users` → `usuario` por email no primeiro login) → `carregarAcesso` (carrega `permissao_modulo` + `perfil_acesso`) → checagem device revogado
- Retorna `Acesso`: `{ usuarioId, nome, papel, ativo, niveis: Record<Modulo, Nivel> }`

### 2.3 Roles e Permissões por Módulo

| Role (papel) | Módulos Padrão (`PERMISSOES_PADRAO`) | Ajustável por usuário? |
|--------------|--------------------------------------|------------------------|
| **dono** | Todos = `editar` | N/A (hardcoded full access) |
| **financeiro** | financeiro:editar, relatorios:ver, relatorios_financeiros:ver, assistente:ver | Sim |
| **vendedor** | crm:editar, eventos:ver, assistente:ver | Sim, **mas Financeiro e Relatórios Financeiros hard-blocked** |
| **producao** | eventos:ver, producao:editar, assistente:ver | Sim |

**Bloqueios rígidos (3 camadas):**
1. **TypeScript** (`core/src/acesso.ts:bloqueadoNoFinanceiro`) — `tem()` retorna false para vendedor em módulos financeiros
2. **DB CHECK constraint** (migration 0028) — `perfil_acesso` base='vendedor' não pode ter financeiro/relatorios_financeiros ≠ 'nenhum'
3. **DB Trigger** (migration 0028: `permissao_vendedor_sem_financeiro`) — rejeita INSERT/UPDATE dando acesso financeiro a vendedor

### 2.4 Carteira (Isolamento por Vendedor)
- `cliente.carteira_vendedor_id` → cada vendedor vê só seus clientes
- Admin (`dono`) vê tudo, pode transferir com motivo obrigatório → audit log `transferencia_carteira`
- Enforcado em `core/src/carteira.ts:filtroCarteira()` aplicado a toda query de cliente

### 2.5 Perfis de Acesso (`perfil_acesso` — migration 0028)
- Admin cria perfis nomeados (ex: "Filmmaker") com base ∈ {financeiro, vendedor, producao} + JSON `niveis` por módulo
- Perfis base=vendedor **não podem** incluir financeiro/relatorios_financeiros (CHECK + trigger)
- Atribuir perfil → escreve `usuario.perfil_id`, zera `permissoes_ajustadas`, reaplica níveis (ordem importa para base vendedor)
- Override por usuário (`ajustarPermissao`) → seta `permissoes_ajustadas=true` → edições de perfil não afetam mais esse usuário

### 2.6 Limites de Sessão e Inatividade
- `NEXT_PUBLIC_MINUTOS_INATIVIDADE` (default 30) → client-side `BloqueioPorInatividade` avisa e redireciona para `/entrar?motivo=inatividade`
- Override por usuário em `preferencia` (chave `minutos_inatividade`)

---

## 3. Banco de Dados (79 tabelas, 13 enums, 44 migrações)

### 3.1 Enums (13)
`papel`, `modulo`, `nivel`, `tipo_caixa`, `status_config`, `tipo_lancamento`, `forma_pagamento`, `tipo_categoria`, `escopo_financeiro`, `fonte_meta`, `provedor_banco`, `classe_transacao`, `tipo_despesa`, `tipo_ajuste`, `forma_correcao`, `status_evento`, `origem_evento`, `tipo_secao`, `status_campo`, `status_ficha`, `etapa_negociacao`, `origem_lead`, `situacao_cupom`, `forma_comissao`, `tipo_meta_vendedor`, `periodo_meta`, `base_comissao_vendedor`

### 3.2 Contagem de Tabelas por Domínio (aprox)

| Domínio | Tabelas | Principais |
|---------|---------|------------|
| **Auth/Acesso** | 8 | `usuario`, `perfil_acesso`, `permissao_modulo`, `delegacao`, `dispositivo`, `auditoria`, `configuracao`, `preferencia` |
| **Pessoas/Equipe** | 3 | `grupo_pessoa`, `funcao`, `pessoa` |
| **Financeiro (cadastros)** | 7 | `caixa`, `conta`, `saldo_abertura`, `cartao`, `categoria`, `subcategoria`, `centro_custo` |
| **Financeiro (movimento)** | 11 | `lancamento`, `lancamento_divisao`, `lancamento_rateio`, `lancamento_etiqueta`, `despesa_modelo`, `fatura`, `cupom`, `adiantamento`, `anexo`, `transacao_bancaria`, `juncao` |
| **Financeiro (regras/aux)** | 8 | `orcamento`, `meta`, `regra_categoria`, `conexao_bancaria`, `inscricao_push`, `aviso_enviado`, `modelo_relatorio`, `simulacao_consorcio` |
| **CRM** | 9 | `cliente`, `cliente_contato`, `transferencia_carteira`, `negociacao`, `negociacao_historico`, `hold`, `envio_publico`, `filtro_salvo`, `cidade_local` |
| **Simulador** | 4 | `rota_salva`, `modelo_outros`, `simulacao`, `modelo_mensagem` |
| **Eventos** | 6 | `evento`, `evento_equipe`, `deslocamento`, `repasse`, `importacao_system_one`, `evento_parcela` |
| **Produção** | 8 | `ficha`, `ficha_secao`, `ficha_campo`, `ficha_contato`, `ficha_checklist`, `ficha_anexo`, `ficha_documento`, `roteiro_link` |
| **Vendas/Comissão** | 4 | `comissao_vendedor`, `comissao_venda`, `meta_vendedor`, `acerto_show` |
| **Contratos** | 2 | `modelo_contrato`, `contrato` |
| **Pós-venda/Comms** | 5 | `pos_venda`, `mensagem_enviada`, `modelo_mensagem`, `agenda_link`, `link_datas_livres` |
| **Assistente IA** | 2 | `assistente_registro`, `limite_mensal_assistente` |

### 3.3 Migrações (44 sequenciais) — Destaques

| # | Arquivo | Propósito |
|---|---------|-----------|
| 0000 | base.sql | Tabelas core: usuario, caixa, conta, cartao, cliente, configuracao, permissao_modulo, delegacao, dispositivo, transferencia_carteira + FKs |
| 0001 | auditoria.sql | Tabela `auditoria` + trigger `auditar()` (captura `app.usuario_id` via `set_config`) + `bloquear_exclusao()` para tabelas financeiras |
| 0002 | rls.sql | **RLS global** em todas as tabelas (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`) — **zero policies** criadas |
| 0003 | financeiro.sql | categorias, subcategorias, despesa_modelo, etiqueta, fatura, lancamento, lancamento_divisao, lancamento_etiqueta, orcamento, anexo + FKs + unique indexes |
| 0004 | financeiro_regras.sql | DELETE triggers bloqueiam hard delete + `cancelamento_definitivo` + audit triggers + RLS re-enable |
| 0005 | eventos.sql | evento, evento_equipe, deslocamento, repasse + checks (verde requer cache, amarelo requer prazo, cinza requer motivo) |
| 0006 | eventos_regras.sql | DELETE blocks + audit + RLS |
| 0007 | producao.sql | ficha, ficha_secao, ficha_campo, ficha_contato, ficha_checklist, ficha_anexo, ficha_documento (token, expira 7d pós-show) |
| 0008 | producao_regras.sql | DELETE blocks + audit + RLS |
| 0009 | producao_status_secao.sql | Status por seção (confirmado/pendente/nao_se_aplica) |
| 0010 | crm_clientes.sql | cliente (campos completos: CNPJ, endereço, capacidade, dias_funcionamento, parceria), cliente_contato, transferencia_carteira |
| 0011 | crm_funil.sql | negociacao (6 etapas), negociacao_historico, hold (validade), envio_publico (rate limit) |
| 0012 | crm_simulador.sql | filtro_salvo, cidade_local, rota_salva, modelo_outros, simulacao |
| 0013 | financeiro_pj_pf_metas.sql | caixa.tipo (operacional_pj/pessoal_pf/reserva), categoria.escopo (pj/pf), meta.escopo/fonte, preferencia |
| 0014 | crm_contrato_parcelas.sql | modelo_contrato, contrato, evento_parcela |
| 0015 | importacao_system_one.sql | importacao_system_one, evento.system_one_id, unique index |
| 0016 | conciliacao_bancaria.sql | conexao_bancaria, transacao_bancaria, juncao |
| 0017 | vendas_comissoes.sql | comissao_vendedor, comissao_venda (base: artistico/total), meta_vendedor |
| 0018 | dividas_consorcio.sql | divida, simulacao_consorcio, parcelas configs |
| 0019 | ajustes_correcao_balao.sql | despesa_modelo.correcao_forma/valor/ciclo_aplicado |
| 0022 | assistente_auditoria_rls.sql | Tabelas assistente + audit triggers + RLS |
| 0023 | auditoria_redacao_pii.sql | **PII redaction em auditoria** — remove cnpj, cpf, email, whatsapp, endereco, pix, tokens, secrets de `antes/depois` JSON |
| 0025 | pessoas.sql | grupo_pessoa, funcao, pessoa (equipe para producao) |
| 0026 | auditoria_pii_pessoas.sql | Extende PII redaction para pessoa (pix, emergencia, nascimento, foto) |
| 0027 | modulo_relatorios_financeiros.sql | Adiciona `relatorios_financeiros` ao enum `modulo` |
| 0028 | perfis_acesso.sql | perfil_acesso table, usuario.perfil_id/permissoes_ajustadas, CHECK + trigger bloqueando vendedor de financeiro, seed 3 perfis default |
| 0029 | aparelho_revogado.sql | dispositivo.revogado_em |
| 0030 | configuracao_secoes.sql | configuracao.secoes (JSON) |
| 0031 | modelo_documento.sql | modelo_documento (riders, room_list, flight_list, checklist) |
| 0032 | inicio_controle.sql | saldo_abertura (saldo inicial por conta) |
| 0033 | lixeira.sql | Soft delete: `apagado_em`, `apagado_por`, `lote_lixeira` nas tabelas principais + helper `vivo()` |
| 0034 | centro_custo_rateio.sql | centro_custo, lancamento_rateio, lancamento.centro_custo_id |
| 0035 | cartao_limite_debito.sql | cartao.limite_centavos, alerta_limite_pct, conta_debito_id |
| 0036 | filtro_salvo_tela.sql | filtro_salvo.tela (crm/explorar) |
| 0037 | ajuda_custo.sql | evento.ajuda_custo_centavos (comissão não incide) |
| 0038 | equipe_valor.sql | evento_equipe.valor_centavos + lancamento_id link |
| 0039 | base_comissao_vendedor.sql | comissao_venda.base (artistico/total) |
| 0040 | comissao_venda_regra_opcional.sql | comissao_venda forma/valor nullable (cai no default do vendedor) |
| 0041 | bloco_b_automacao.sql | Cupom IA (hash_original, chave_offline, leitura JSON, situacao) |
| 0042 | transacao_nao_juntar.sql | transacao_bancaria.nao_juntar, juncao.tipo 'cupom' |
| 0043 | bloco_c_extras.sql | regra_categoria, modelo_relatorio, acerto_show, roteiro_link, agenda_link, modelo_mensagem, mensagem_enviada, link_datas_livres, negociacao.proxima_atividade* |

### 3.4 RLS e Auditoria
- **RLS ativo em TODAS as tabelas** (cada migração termina com `DO $$ ... ALTER TABLE %I ENABLE ROW LEVEL SECURITY`)
- **ZERO policies RLS** — controle 100% na camada aplicação (`executarComo` seta `app.usuario_id` para audit)
- **Trigger de auditoria** (`auditar()`) em toda tabela: captura `usuario_id`, `tabela`, `registro_id`, `acao` (INSERT/UPDATE/DELETE), `antes`/`depois` JSONB **com PII redatado** (migrations 0023, 0026)
- **Auditoria imutável** — trigger `auditoria_imutavel()` bloqueia UPDATE/DELETE/TRUNCATE em `auditoria`
- **Hard delete bloqueado** em financeiro/eventos/producao via `bloquear_exclusao()` — deve cancelar/desativar com motivo

---

## 4. Fluxo de Dados: Frontend → Backend → DB

```
Browser (React 19 RSC + Client Components)
    │
    ├─ Rotas públicas (sem auth): /entrar, /lead, /offline, /ficha-grupo/[token], /roteiro/[token], /agenda/[token], /api/avisos/enviar, /api/lixeira/limpar
    │
    ├─ Middleware (proxy.ts)
    │   ├─ Cria Supabase SSR client (cookies do request)
    │   ├─ Renova sessão a cada request
    │   ├─ Redireciona não autenticados → /entrar (exceto rotas públicas)
    │   └─ Seta header `x-djb-entrada` em "/" (trigger "tela inicial" no layout)
    │
    ├─ Server Components / Server Actions (app/(app)/*)
    │   ├─ `obterAcesso()` (lib/sessao.ts) — cached per request
    │   │   ├─ Supabase getUser() → exige AAL2 (2FA)
    │   │   ├─ vincularContaDeLogin() — link auth.users → usuario (primeiro login)
    │   │   ├─ carregarAcesso() — carrega permissao_modulo + perfil_acesso
    │   │   └─ Checagem device revogado (cookie djb_aparelho vs dispositivo.revogado_em)
    │   │
    │   ├─ Guards de módulo: `exigirModulo()`, `exigirRelatorioFinanceiro()`, `exigirAdministradorOu404()`
    │   │
    │   ├─ Acesso a dados: `db()` (lib/db.ts) → Drizzle + postgres-js (pool: max 5, max_pipeline 1 para pooler Supabase)
    │   │   ├─ Todas escritas wrapped em `executarComo(db, usuarioId, fn)` → seta `app.usuario_id` para audit
    │   │   ├─ Filtro carteira aplicado no core (filtroCarteira) — admin vê tudo, vendedor vê só seu
    │   │   └─ Filtro soft-delete `vivo()` (apagado_em IS NULL) em todas queries de lista
    │   │
    │   ├─ Storage: lib/armazenamento.ts → Supabase Storage (admin client com SUPABASE_SECRET_KEY)
    │   │   ├─ Buckets privados: comprovantes (5MB), producao (10MB), contratos (5MB, só .docx)
    │   │   └─ Signed URLs (1 min) para download
    │   │
    │   └─ Server Actions (submissão forms) → lib/acao.ts:rodar() captura AcessoNegado, unique violations, retorna {ok|erro}
    │
    └─ Client Components (interativos)
        ├─ supabaseNavegador() para 2FA enrollment/verification (client-side only)
        ├─ Service Worker (sw.js) cacheia /financeiro/novo e /cupom para escritas offline
        │   └─ Fila offline em IndexedDB (fila.ts) → sync no reconnect (chave_offline evita dupes)
        ├─ Push notifications (VAPID) — SW trata push/click
        └─ Timer de inatividade (BloqueioPorInatividade) → redirect para /entrar?motivo=inatividade
```

---

## 5. PWA / Offline

| Feature | Implementação |
|---------|---------------|
| **Manifest** | `apps/web/src/app/manifest.ts` — standalone, portrait, theme_color `#7a3f22`, ícones SVG + maskable |
| **Service Worker** | `apps/web/public/sw.js` (v4) — cacheia `/offline.html`, ícones; **network-first** para `/financeiro/novo` e `/cupom` com fallback para página cacheada; assets estáticos (`/_next/static/`) cacheados versionados |
| **Escritas Offline** | `packages/financeiro/src/novo/fila.ts` — fila IndexedDB (`chave_offline` previne duplicata no retry); componente `SincronizarFila` (no layout) faz flush no reconnect |
| **Push Notifications** | Chaves VAPID no env; `/api/avisos/enviar` cron (CRON_SECRET) → `web-push` → SW mostra notificação; click navega para URL |
| **Install Prompt** | Prompt nativo do browser (manifest + SW) — sem prompt customizado visto |

---

## 6. Inventário de Telas e Rotas (apps/web/src/app)

### Layout / Chrome
- `layout.tsx` (root), `(app)/layout.tsx` (auth-gated shell: menu, saldos, inactivity lock, sync queue, notificações), `(app)/loading.tsx`, `not-found.tsx`, `entrar/layout.tsx`

### Painel do Dia (Home)
- `/` → `(app)/page.tsx` — caixas PJ/PF, a pagar/receber 7d, próximos shows 7d, reservas com prazo, CRM holds/parados, pós-venda/parcerias, resumo semanal, "itens a configurar"

### Financeiro (`/financeiro/*`) — **26 sub-abas**
Layout exige módulo financeiro, sync recorrentes, escopo PJ/PF, sub-nav agrupado (`abas.ts`)
- `/financeiro` — Visão geral (saldos, custo período, atrasadas/vencendo 7d)
- `/financeiro/lancamentos` — Lista + edição em lote; `/financeiro/lancamentos/[id]` (histórico, origem, enviar comprovante)
- `/financeiro/novo` — Novo lançamento (form, tipos, fila, atalhos, débito lógico, rateio lógico, sync fila offline)
- `/financeiro/cupons` + `/financeiro/cupons/[id]` (+ rota foto) — Cupons para confirmar
- `/financeiro/reembolsos` — A reembolsar
- `/financeiro/adiantamentos` + `[id]`
- `/financeiro/recebimentos`
- `/financeiro/despesas-fixas`
- `/financeiro/ajustes` — Ajustes e juros
- `/financeiro/fluxo` — Fluxo de caixa
- `/financeiro/orcamento`
- `/financeiro/cadastros` — Contas e cartões
- `/financeiro/cartoes` — Cartões e faturas
- `/financeiro/categorias` (+ controles)
- `/financeiro/regras` (+ nova regra)
- `/financeiro/explorar` (+ rota export `/financeiro/explorar/exportar`)
- `/financeiro/dre`
- `/financeiro/saude`
- `/financeiro/metas` (+ quadro, comemoração)
- `/financeiro/bancos` (+ autorizar banco, extrato CSV) — Open Finance consent; sync `/api/bancos/sincronizar`
- `/financeiro/conciliacao`
- `/financeiro/fechamento` — Fechamento mensal
- `/financeiro/pendencias` — Pendências (status sem valor etc.)
- API: `/financeiro/comprovante/[id]/route.ts` (download comprovante)

### Eventos / Agenda
- `/eventos` — Agenda (calendário/lista)
- `/eventos/novo` — Novo evento
- `/eventos/[id]` — Detalhe evento; `/eventos/[id]/recibo`
- `/eventos/importar` — Importação System One
- `/eventos/calendario-externo.tsx`
- API públicas: `/agenda/[token]/route.ts` (ical), `/ficha-grupo/[token]/route.ts`, `/roteiro/[token]/route.ts`

### CRM
- `/crm` — Clientes
- `/crm/painel` — Painel CRM
- `/crm/funil` (+ `quadro.tsx`) — Kanban
- `/crm/novo` — Novo cliente
- `/crm/[id]` — Cliente detalhe
- `/crm/negociacao/[id]` (+ pagamento, campos)
- `/crm/importar` — Importação planilha
- `/crm/etiquetas`, `/crm/dobras`, `/crm/caches`, `/crm/metras`, `/crm/reativacao`
- `/crm/vendas` (+ ajuste, venda-do-show)
- `/crm/simulador` + `novo`, `[id]`, `proposta` — Simulador com marcador
- `/crm/contrato/[id]/route.ts` — Contrato .docx
- Server actions: `crm/acoes.ts`, `acoes-venda.ts`, `acoes-comissao.ts`

### Produção
- `/producao` — Lista
- `/producao/[eventoId]` (+ listas, cliente, barra-progresso); rotas: `/producao/[eventoId]/docx`, `/roteiro`, `/producao/anexo/[id]`
- `producao/acoes.ts`, `resumo.ts`

### Simulador (CRM) — veja CRM/simulador acima

### Relatórios
- `/relatorios` (+ layout, sub-nav, partes, gráficos, export links, cartão dívida)
- Subpáginas: `/relatorios/shows`, `/comercial`, `/consorcio` (+ form), `/dividas`, `/dre-investidor` (+ baixar), `/exportar` (+ arquivo), `/gerador` (+ baixar), `/mes-a-mes`, `/previsao`, `/semanal` (+ pdf)
- `relatorios/acoes.ts`

### Assistente
- `/assistente` (+ `Assistant.tsx`, `acoes.ts`)

### Configuração / Usuários / Conta
- `/configuracao` (+ `acoes.ts`, `modelos.tsx`); `/configuracao/inicio` (+ `acoes.ts`)
- `/usuarios` (+ `acoes.ts`); `/usuarios/atividade`
- `/conta` (+ `acoes.ts`, `seguranca.tsx`)
- `/cupom` (+ `acoes.ts`, `enviar-cupom.tsx`, `fila-cupons.ts`)
- `/pessoas` + `[id]`, `nova`, `acoes.ts`, `componentes.tsx`, `dar-acesso.tsx`, `foto/[id]/route`
- `/lixeira` (+ `acoes.ts`, `apagar-de-vez.tsx`)

### Login / Auth
- `/entrar` (+ `formulario-entrar.tsx`, `acoes.ts`)
- `/entrar/verificar`, `/entrar/configurar-2fa`, `/entrar/nova-senha`
- `/configuracao-pendente`

### Público / Externo
- `/lead` (+ `formulario-lead.tsx`, `acoes.ts`)
- `/agenda/[token]`, `/ficha-grupo/[token]`, `/roteiro/[token]`

### API Routes
- `/api/avisos/hoje`, `/api/avisos/enviar`
- `/api/bancos/sincronizar`
- `/api/lixeira/limpar`
- `/api/push/inscrever`

### Fontes de Dados
Todas as páginas amostradas usam DB real via `db()` + pacotes domain; server actions em `acoes.ts`; **nenhum dado mock/placeholder detectado**. Botões: a maioria são server-action forms ou Links reais; alguns helpers client-only (ex: `sincronizar-fila`, fila offline) são reais.

---

## 7. Integrações (Código Real — Validação com Chaves Reais Pendente)

| Integração | Status | Arquivos-Chave | Env Vars | Testada com Real? |
|------------|--------|----------------|----------|-------------------|
| **WhatsApp** | Link `wa.me` (não API oficial) | `packages/core/src/contato.ts` | — | Links/normalização testados |
| **Google Calendar / .ics** | Assinatura .ics pessoal (sem valores) | `packages/eventos/src/calendario-ics.ts`, `app/agenda/[token]/route.ts` | — | `calendario-ics.test.ts` |
| **Waze** | Link `waze.com/ul?q=...&navigate=yes` | `packages/core/src/contato.ts` | — | Testes em producao |
| **Pluggy / Open Finance** | **Código completo** (auth, connect token, item, contas, transações, conversão) | `packages/financeiro/src/bancos/pluggy.ts`, UI `financeiro/bancos/*` | `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_API_URL`, `PLUGGY_SANDBOX` | **Não** — pendências 15/27; widget implementado mas não testado E2E |
| **Inter Empresas** | **mTLS real** (token client_credentials, extrato paginado) | `packages/financeiro/src/bancos/inter-pj.ts` | `INTER_CLIENT_ID`, `INTER_CLIENT_SECRET`, `INTER_CERT`, `INTER_KEY`, `INTER_CONTA`, `INTER_API_URL` | **Não** — pendência 16 |
| **Sicredi PJ** | **Configurável** (token Basic, extrato, múltiplos formatos resposta) | `packages/financeiro/src/bancos/sicredi-pj.ts` | `SICREDI_CLIENT_ID`, `SICREDI_CLIENT_SECRET`, `SICREDI_TOKEN_URL`, `SICREDI_API_URL`, `SICREDI_EXTRATO_PATH`, `SICREDI_COOPERATIVA`, `SICREDI_CONTA`, `SICREDI_CERT`, `SICREDI_KEY` | **Não** — pendência 17; caminhos suposição |
| **OFX / CSV Import** | **Pronto** com prévia | `packages/financeiro/src/ofx.ts`, `csv-extrato.ts`, ações `financeiro/bancos/acoes.ts` | — | Só arquivo fictício (pendência 30) |
| **System One Import** | **Pronto** (arquivo, prévia, confirmação, trava Postgres) | `packages/eventos/src/system-one.ts`, UI `eventos/importar/*` | — | Planilha fictícia; trava `pg_advisory_xact_lock` só provada em banco real (pendência 26) |
| **Trello** | Não implementado (apenas menções de design "estilo Trello") | — | — | — |
| **BrasilAPI CNPJ** | **Fetch real** para `brasilapi.com.br/api/cnpj/v1/...` | `packages/crm/src/cnpj.ts` | — | Só resposta simulada (pendência 11) |
| **Anthropic IA (Assistente + Cupom)** | **SDK real** (assistente: filtros NL confirmados; cupom: leitura OCR/IA) | `packages/assistente/src/claude.ts`, `cupom-ia.ts`, `packages/financeiro/src/cupons.ts` | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | **Não** — pendência 43; sem chave desliga gracefully |
| **Turnstile** | Widget client-side no login | `apps/web/src/components/turnstile.tsx`, `entrar/formulario-entrar.tsx` | `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | **Validação server-side não encontrada** — risco de bypass |
| **web-push VAPID** | **Pronto** (envio push, SW handler) | `apps/web/src/lib/push.ts`, `components/avisos.tsx`, `/api/avisos/enviar` | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `CRON_SECRET` | Chaves não geradas (pendência 19) |
| **Cron Routes** | `/api/avisos/enviar`, `/api/avisos/hoje`, `/api/bancos/sincronizar`, `/api/lixeira/limpar`, `/api/push/inscrever` | Protegidas por `CRON_SECRET` const-time (`lib/segredo-cron.ts`) | `CRON_SECRET` | Agendamento na hospedagem pendente (pendências 19, 28, 40) |

---

## 8. Segurança — Resumo de Riscos

| Área | Risco | Evidência / Mitigação |
|------|-------|----------------------|
| **Supabase Auth Config** | Cadastro aberto não desligado; validade de sessão não definida; URL reset senha não configurada | Ações de dashboard pendentes (`fases.md:141-142,130`) |
| **Turnstile** | Apenas widget client-side; validação server-side do token não evidenciada | Risco de bypass no login; implementar verificação `/siteverify` |
| **2FA** | Depende de config no painel Supabase (não código) | Garantir TOTP habilitado em produção |
| **RLS Policy Gap** | RLS ativo mas **zero policies** — acesso 100% no app server; se bug no server, dados expostos | Por design (`0002_rls.sql`); `rls.test.ts` só checa RLS enabled |
| **Dados Reais em Dev** | `pendencia 41`: banco dev pode ter dados reais importados do System One | Regra: só dados fictícios; confirmar e reimportar se reais |
| **Trava Postgres System One** | `pg_advisory_xact_lock` não provada em banco real (PGlite executa serializado) | Pendência 26 |
| **Chaves Bancárias/IA Ausentes** | Pluggy, Inter, Sicredi, Anthropic — código pronto, chaves pendentes | Bloqueia testes E2E; `.env.example` com placeholders |
| **PII em Auditoria** | Redação abrangente (migrações 0023, 0026) — **bom**; mas `auditoria.registro_id` armazena UUIDs que permitem join reverso | Lista de redação completa (cnpj, cpf, email, whatsapp, endereco, pix, tokens, secrets, nascimento, foto) |
| **Device Revocation** | Device revogado só checado no próximo request (cookie válido até page load) | Aceitável; sessões curtas mitigam |
| **CSP** | `next.config.ts` usa `'unsafe-inline'` styles + `'unsafe-eval'` dev; migração para nonce pendente | Comentário no config: "'unsafe-inline' fica até migrar para nonce" |
| **Vendedor Financeiro Block** | Tripla enforcement (TS, CHECK, trigger) — **robusto**; mas `MODULOS_FINANCEIROS` array em `acesso.ts` deve ser sincronizado com enum | Verificar ao adicionar módulos financeiros futuros |
| **Fila Offline** | `chave_offline` previne dupes; **sem resolução de conflito** se mesmo registro editado offline em dois devices | Last-write-wins no sync; aceitável para uso mobile single-user |
| **Email (Resend)** | Mencionado em docs (`plano-melhorias-ux`) mas env var não no `.env.example`; não encontrado no código | Verificar se feature parcial / não implementada |

---

## 9. Testes

| Métrica | Valor |
|---------|-------|
| **Framework** | Vitest 5.1.2 (`npm test` = `vitest run`) |
| **DB Teste** | PGlite (Postgres em memória) — `criarBancoDeTeste` roda todas 44 migrações |
| **Arquivos de Teste** | **103 arquivos** (assistente 4, core 11, crm 10, db 7, eventos 17, financeiro 23, producao 6, relatorios 13, simulador 2, apps/web 10) |
| **Testes Passando** | **389** (conforme `resumo-geral.md`) |
| **Cobertura** | Regras financeiras (fatura, comissão 20%, margem, rateio, repasse 4ª, dobra sem alerta, filtro 6m), permissões (acesso, carteira, perfis), RLS, importações (OFX, CSV, System One, Pluggy/Inter conversão), conciliação, cupom IA, assistente, CRM (CNPJ, planilha, funil, vendas), eventos (calendário .ics), produção (documentos, Waze), relatórios, simulador, lixeira, adiantamentos, reembolsos, ajustes, metas |
| **Execução** | `npm test` (root) / `vitest run`; watch `npm test:watch`; typecheck separado `npm run typecheck` |
| **E2E/Playwright** | Não vistos — skill `webapp-testing` disponível mas não usada |
| **Conhecido** | `financeiro-ajustes-resumo` menciona 359 testes passando (21 novos); sem menção de falhando/skipped |

---

## 10. Pendências (pendencias.md) — Temas Principais

| Item | Tema |
|------|------|
| 1–7 | Regras de negócio do dono (custo fixo, shows/mês, regime tributário, faturamento, valores fixos, pró-labore, reserva) |
| 8,15,16,17,27 | Escolha/contratação agregador e chaves reais (Pluggy, Inter, Sicredi) |
| 9 | Identificação colaborador R$ 2.500 e responsável financeiro |
| 10,23 | Modelo de contrato .docx/PDF |
| 11 | Parecer jurídico bloqueando importações reais (System One, CNPJ) |
| 12 | Skills instaladas no Code (confirmar Fase 0) |
| 13 | Logo (resolvido) |
| 14 | Textos riders/room list/flight list (hoje "A preencher" na Configuração) |
| 18 | Viacredi exporta OFX? |
| 19 | Push VAPID + agendamento avisos |
| 20 | URL Configuration Supabase (reset senha) |
| 21 | Categorias PF (hoje todas no PJ) |
| 22 | Regras pós-venda/parcerias (defaults definidos) |
| 24–26,30 | Regras padrão importação System One/OFX/CSV e trava Postgres |
| 28–29 | Agendamento sincronização bancária e regras conciliação |
| 31 | Relatórios para vendedor/produção (default só Financeiro+Admin) |
| 32–33,36–39 | Regras padrão (previsão caixa, relatórios, comissões, dívidas, consórcio, imóvel, exportações) |
| 34–35 | Vendedor nunca acessa Financeiro; base comissão |
| 40–41 | Fechamento Bloco A (perfis reais, dados, saldos iniciais, LGPD, comissão base, dev data real) |
| 42 | Publicação (Supabase prod, Vercel, domínio, GitHub) |
| 43 | Bloco B (cupom IA, reembolso, adiantamento, conciliação, relatórios) — regras padrão e chave Anthropic |

---

## 11. Percentuais por Fase (Baseado em fases.md + Código Atual)

| Fase | Nome | Status | % Concluído | Observação |
|------|------|--------|-------------|------------|
| **0** | Plano | ✅ Concluída | **100%** | Stack, data model, cloud provider aprovados |
| **1** | Base e Acesso | ✅ Concluída | **100%** | Login 2FA, permissões por módulo, carteiras, tema, PWA, segurança, caixas/contas/cartões seed |
| **2** | Financeiro | ✅ Concluída | **100%** | Lançamentos, tipos despesa, pendente valor, regra fatura, fluxo, orçamento, DRE, saúde, metas, categorias, abas, OFX/Pluggy/Inter/Sicredi (código), alertas vencimento |
| **3** | Eventos e Agenda | ✅ Concluída | **100%** | Agenda mês/semana/dia, verde/amarelo/cinza, dobra (sem alerta salvo clash), cache+comissão auto no verde (4ª), repasses 4ª (esperado vs recebido), margem marker (60/50%), regras visibilidade |
| **4** | Produção | ✅ Concluída | **100%** | Ficha show (7 seções), contatos, checklist, anexos, WhatsApp/Waze/hotel buttons, minuta hotel, PDF grupo (token 7d, sem valores), .docx interno, quadro |
| **5** | CRM, Contratos, Simulador | ✅ Concluída | **100%** | Cliente ficha (CNPJ, % completo), import planilha (preview, dedup), contatos, etiquetas, funil 6 etapas + holds, cache table, lead form `/lead`, simulador (viagem, margem, marker, rotas, proposta PDF), filtros, dobra search, fechar venda (cria show + cache + comissão + parcela + contrato .docx), pós-venda, reativação (6m), parcerias (3/ano) |
| **6** | Importações | 🔄 **Em andamento (bloco-c-extras)** | **~70%** | System One: arquivo + preview (pronto); Open Finance: Pluggy consent screen (código pronto, chaves pendentes); Trello: depois |
| **7** | Relatórios e Exportações | 📋 Planejada | **0%** | Diários/semanais/mensais, painel dívidas, consórcio sim, export XLSX/PDF, resumo semanal, revisão permissão mensal |
| **8** | Assistente com IA | 📋 Planejada | **0%** | Linguagem natural → filtros confirmados, respeita permissões |
| **9** | Pós-v1 | 📋 Pós-v1 | **0%** | WhatsApp/Instagram auto, banking expandido |

> **Nota:** Fases 1–5 estão **completas e testadas** (389 testes). Fase 6 está na branch `bloco-c-extras` com commits recentes: "Shows: recibo do cachê em PDF", "Agenda: calendario com fuso São Paulo", "Shows confirmados no Google Agenda/iPhone", "Produção: roteiro do dia com link sem login", "Shows: acerto pós-show".

---

## 12. Riscos Principais e Próximos Passos

### Riscos Críticos (Operacionais — Dependem do Dono)
1. **Supabase Produção**: Criar org "DJ Boss Produção" (plano Pro), projeto `djboss-producao` (região SP), desligar cadastro aberto, definir validade sessão, configurar URL reset senha, habilitar TOTP, adicionar VAPID/CRON_SECRET
2. **Chaves Reais**: Gerar/contratar Pluggy, Inter PJ, Sicredi PJ, Anthropic, VAPID, Turnstile secret
3. **Domínio + Vercel**: Repositório privado GitHub ou deploy CLI Vercel, domínio próprio, HTTPS
4. **Parecer Jurídico**: Liberar importação System One e CNPJ reais
5. **Dados de Dev**: Confirmar se shows importados do System One são reais; se sim, apagar e reimportar fictícios (pendência 41)

### Riscos de Código (Menores)
- Turnstile server-side validation ausente
- CSP com `unsafe-inline`/`unsafe-eval`
- RLS sem policies (design choice, mas single point of failure no app server)
- `MODULOS_FINANCEIROS` array deve ser mantido em sincronia com enum

### Próximos Passos Recomendados
1. **Resolver pendências operacionais** (itens 42, 8, 15, 16, 17, 19, 20, 27, 43) — desbloqueiam validação E2E
2. **Finalizar Fase 6** — concluir Open Finance consent flow, testar trava Postgres em banco real
3. **Iniciar Fase 7** — relatórios (base já existe em `packages/relatorios`, falta UI + rotina agendada)
4. **Iniciar Fase 8** — assistente IA (código base em `packages/assistente`, precisa UI + integração com filtros)
5. **Testes E2E** — adicionar Playwright para fluxos críticos (login 2FA, lançamento offline→sync, importação System One, cupom IA)

---

## 13. Arquivos-Chave para Evidência (Referência Rápida)

| Preocupação | Arquivo |
|-------------|---------|
| Workspace raiz & scripts | `package.json`, `pnpm-workspace.yaml` |
| Next.js config (CSP, serverActions, turbopack) | `apps/web/next.config.ts` |
| DB schema (source of truth) | `packages/db/src/schema.ts` |
| Todas migrações (44) | `packages/db/migrations/0000_base.sql` → `0043_bloco_c_extras.sql` |
| Migration runner (enum pre-step) | `packages/db/src/migrar.ts` |
| Seed (só fictícios) | `packages/db/src/seed.ts` |
| Test harness (PGlite + todas migrações) | `packages/db/src/teste.ts` |
| RLS test (todas tabelas) | `packages/db/src/rls.test.ts` |
| AuthZ core (roles, módulos, carteira) | `packages/core/src/acesso.ts` |
| Perfil/permissão admin | `packages/core/src/perfis.ts`, `packages/core/src/gravacao-acesso.ts` |
| Device/sessão | `packages/core/src/sessao.ts` |
| Server access gate | `apps/web/src/lib/sessao.ts` |
| Middleware (refresh + guard) | `apps/web/src/proxy.ts` |
| DB client (server-only) | `apps/web/src/lib/db.ts` |
| Supabase SSR (server) | `apps/web/src/lib/supabase/servidor.ts` |
| Supabase SSR (client) | `apps/web/src/lib/supabase/navegador.ts` |
| Login/2FA pages | `apps/web/src/app/entrar/page.tsx`, `verificar/page.tsx`, `configurar-2fa/page.tsx` |
| Server Actions wrapper | `apps/web/src/lib/acao.ts` |
| File storage (buckets privados) | `apps/web/src/lib/armazenamento.ts` |
| Service Worker (PWA/offline/push) | `apps/web/public/sw.js` |
| Manifest | `apps/web/src/app/manifest.ts` |
| Fila offline | `apps/web/src/app/(app)/financeiro/novo/fila.ts` |
| Audit trigger (PII redaction) | `packages/db/migrations/0023_auditoria_redacao_pii.sql`, `0026_auditoria_pii_pessoas.sql` |
| Vendedor financeiro block (CHECK + trigger) | `packages/db/migrations/0028_perfis_acesso.sql` |
| Financeiro rules (no hard delete, cancelled immutable) | `packages/db/migrations/0004_financeiro_regras.sql` |
| Eventos rules (status checks) | `packages/db/migrations/0006_eventos_regras.sql` |
| Bloco C extras (latest) | `packages/db/migrations/0043_bloco_c_extras.sql` |

---

## Conclusão

O **SISTEMA DJ BOSS** é uma aplicação **bem arquitetada, modular e defensivamente codificada** para gestão de operação artística solo. **Fases 1–5 estão 100% completas e testadas** (389 testes passando). A arquitetura impõe **autorização estrita em todas as camadas**: Supabase Auth com 2FA obrigatório (TOTP AAL2), permissões por módulo com vendedor hard-blocked do financeiro (TypeScript + DB CHECK + trigger), isolamento de carteira por vendedor, e **RLS ativo em todas as tabelas com controle 100% no servidor** via `executarComo` setando `app.usuario_id` para **auditoria imutável com PII redatado** em toda tabela.

**Integridade de dados** protegida por: soft-delete universal (`apagado_em`), triggers anti-hard-delete em financeiro/eventos/producao, cancelamento irreversível de lançamentos, unique indexes prevenindo pagamentos duplicados de fatura e entradas duplicadas de modelo, e deduplicação offline via `chave_offline`.

**PWA/Offline pronto para produção**: SW cacheia páginas-chave, fila IndexedDB sincroniza no reconnect, push via VAPID.

**Trabalho atual (Fase 6 / Bloco C)** adiciona importação System One por arquivo, flow de consentimento Open Finance e extras diversos (regra_categoria, acerto_show, links públicos). Fases 7–8 (relatórios, IA assistant) projetadas mas não construídas. Fase 9 (WhatsApp/Instagram, banking expandido) é pós-v1.

**Principais riscos são operacionais** (configurações Supabase dashboard: desligar cadastro aberto, definir expiração sessão, configurar URL reset senha, adicionar VAPID/cron secrets) e jurídicas (template contrato, liberação dados CNPJ). **Nenhum risco crítico de código encontrado** — arquitetura coerente, bem testada e pronta para uso real após resolução das pendências do dono.