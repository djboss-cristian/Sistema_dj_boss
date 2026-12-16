# Diagnóstico do Estado Atual — DJ Boss Sistema

**Data:** 2026-12-15  
**Branch:** `bloco-c-extras` (base de PR: `main`)  
**Escopo:** auditoria estática do repositório local (sem alterações de código de produto)

---

## 1. Resumo executivo

O DJ Boss Sistema está em estágio avançado de implementação (monorepo funcional, módulos principais criados, migrations até 0045, 75 páginas no app web, 93 testes nos pacotes, 5 rotas de API/cron). O núcleo de CRM, Financeiro, Eventos/Agenda, Produção, Relatórios, Simulador e Assistente existe no código.

Os principais bloqueios para “uso real em produção” não são de feature básica: são **configuração/infra de produção** (Supabase Pro + `.env.producao.local` + Vercel + segredos/cron) e **pendências externas** (Open Finance/bancos, parecer jurídico para importação real, credenciais Pluggy/Inter/Sicredi). O ambiente local de pnpm/workspace está saudável (`pnpm -r list` resolve os 10 pacotes).

---

## 2. Estado técnico (comprovado no repo)

### 2.1 Stack e estrutura
- Monorepo `pnpm` (`pnpm-workspace.yaml`: `apps/*`, `packages/*`).
- Node `v26.14.0`, pnpm `12.26.0`, npm `11.21.3` (local).
- App web: Next.js `16.4.6` + React `19.3.0` + TypeScript (`apps/web`).
- Banco: Postgres/Supabase via Drizzle ORM (`packages/db`, `drizzle-orm`, `postgres`).
- Testes: Vitest (`vitest.config.ts`, 93 arquivos `*.test.ts` em `packages/`).

### 2.2 Pacotes (workspace)
- `apps/web` (`@djboss/web`)
- `packages/assistente`, `core`, `crm`, `db`, `eventos`, `financeiro`, `producao`, `relatorios`, `simulador`

### 2.3 Banco/migrations
- 47 entradas em `packages/db/migrations` (até `0045_vendedor_financeiro_pf.sql` + `meta/`).
- Scripts prontos:
  - `pnpm run db:migrate` (usa `apps/web/.env.local`)
  - `pnpm run db:migrate:producao` (usa `apps/web/.env.producao.local`)
  - `pnpm run db:preparar:producao` (cria dono/caixas/categorias sem dados de exemplo)

### 2.4 App web (superfície)
- 75 `page.tsx` sob `apps/web/src/app/(app)`.
- Módulos visíveis em rotas: `financeiro`, `crm`, `eventos`, `producao`, `relatorios` (dentro de financeiro), `configuracao`, `conta`, `usuarios`, `pessoas`, `lixeira`, `assistente`, `cupom`.
- 5 rotas API:
  - `/api/avisos/enviar` (cron, protegido por `CRON_SECRET`)
  - `/api/avisos/hoje`
  - `/api/bancos/sincronizar` (cron, protegido por `CRON_SECRET`)
  - `/api/lixeira/limpar` (cron)
  - `/api/push/inscrever`

### 2.5 Agendamentos (Vercel Cron)
`vercel.json` já define:
- `0 11 * * *` → `/api/avisos/enviar` (~08:00 BRT)
- `0 10 * * *` → `/api/bancos/sincronizar` (~07:00 BRT)
- `0 9 * * *`  → `/api/lixeira/limpar` (~06:00 BRT)

### 2.6 Ambiente/segredos
- `.env.example` completo (Supabase, DB, VAPID/cron, Pluggy/Inter/Sicredi, Anthropic).
- `apps/web/.env.local` **existe** (desenvolvimento).
- `apps/web/.env.producao.local` **não existe** no momento.
- `.gitignore` ignora `.env*` (segredos não versionados) — correto.

---

## 3. O que já está encaminhado (base de produto)

- Autenticação Supabase + 2FA (previsto no fluxo), perfis/permissões por módulo/escopo, carteiras.
- Financeiro: lançamentos, categorias, cartões/contas, conciliação, cupons, DRE, fluxo, fechamento, regras, repasses/adiantamentos/reembolsos (estrutura de rotas presente).
- CRM: clientes, funil, metas, vendas/comissões, simulação, contrato, importação, dobras/reativação.
- Eventos/Agenda e Produção: cadastro, ficha, roteiros/ficha-grupo (rotas públicas de ficha/roteiro no app).
- Assistente com IA (pacote + rotas/telas) e captura de cupom com IA (depende de `ANTHROPIC_API_KEY`).
- PWA/manifest/ícones/SW presentes em `apps/web/public`.

> Observação: este diagnóstico confirma presença/estrutura no código; não substitui validação funcional manual em ambiente rodando.

---

## 4. Pendências e bloqueios (priorizados)

### P0 — Bloqueios para publicar/usar em produção
1. **Criar Supabase Pro (São Paulo) e projeto de produção** (separado do dev).
2. **Criar `apps/web/.env.producao.local`** com `DATABASE_URL`, `DONO_NOME`, `DONO_EMAIL` (conforme `docs/produto/publicacao.md`).
3. **Rodar migrations + preparação de produção**:
   - `pnpm run db:migrate:producao`
   - `pnpm run db:preparar:producao`
4. **Configurar Auth no Supabase** (signup off, senha forte, TOTP, redirect URLs de produção).
5. **Deploy na Vercel** + variáveis de ambiente de produção + `CRON_SECRET` + VAPID (para push) + checagem dos 3 crons.
6. **Onboarding real**: criar usuário dono no Auth, validar 2FA, cadastrar perfis/dados reais, definir saldos de abertura/data de início.

### P1 — Pendências externas (não bloqueiam o core, bloqueiam integrações reais)
- **Open Finance/agregador** (pendência 8): definir Pluggy vs Belvo vs direto (Pluggy já tem base no código).
- **Pluggy** (15/27): criar conta/chaves, testar fluxo real (widget/connect).
- **Inter Empresas** (16) e **Sicredi PJ** (17): credenciais/certificados/endpoints/validação com conta real.
- **Viacredi OFX** (18/30): validar export real e ajustar parser se necessário.
- **Parecer jurídico** (11): obrigatório antes de importar/usar dados reais de contatos da agência (System One/planilhas reais).
- **System One** (24/25): importação real só após parecer jurídico; regras padrão já registradas.

### P2 — Operação/qualidade (recomendado antes do go-live)
- Confirmar execução real dos crons na Vercel (avisos, sync bancos, limpeza lixeira).
- Validar push no celular (PWA instalado; iOS exige instalação na tela inicial).
- Rodar `pnpm test` e `pnpm typecheck` no estado atual e registrar resultado.
- Revisão LGPD final antes de publicar (dados reais, acessos, auditoria, retenção).
- Definir rotina de backup/restore (Supabase Pro) e responsável.

---

## 5. Riscos e pontos de atenção

- **Dados reais em dev**: docs indicam que o banco de desenvolvimento pode conter dados importados que parecem reais; antes de compartilhar/publicar, limpar/recriar com dados fictícios ou usar fluxo de zerar dados (quando disponível).
- **`.env.local` existe localmente** (correto para dev, mas contém segredos locais): garantir que nunca será commitado (já ignorado).
- **`apps/web/src/app/(app/` (diretório com parêntese sobrando) aparece no working tree como untracked** — revisar se é lixo acidental antes de commits/deploy.
- **Vercel CLI não instalada** no ambiente local (não bloqueia deploy via GitHub, mas reduz praticidade de `env pull/deploy/logs`).
- **Supabase CLI desatualizado** (3.5.0, disponível 3.6.0) — baixa prioridade.

---

## 6. Próximos passos recomendados (ordem prática)

1. **Confirmar base local**: `pnpm install` (se necessário), `pnpm typecheck`, `pnpm test` (registrar falhas reais x pré-existentes).
2. **Fechar P0 de produção**: criar projeto Supabase Pro SP, gerar `apps/web/.env.producao.local`, rodar `db:migrate:producao` e `db:preparar:producao`.
3. **Publicar na Vercel** (GitHub privado ou CLI), configurar envs e `CRON_SECRET`.
4. **Configurar Auth/2FA/redirect URLs** e criar usuário dono.
5. **Smoke test de uso real** (login 2FA, criar evento, lançar receita/despesa, conciliar, gerar relatório, abrir ficha/roteiro).
6. **Depois**: credenciais bancárias/Open Finance e importações reais (somente após parecer jurídico).

---

## 7. Pendências de decisão (donos)

- Agregador Open Finance (Pluggy/Belvo/direto) e cronograma de credenciamento bancário.
- Parecer jurídico para uso/importação de dados reais da agência (bloqueia importação real).
- Domínio final e estratégia de publicação (repositório privado + Vercel Git ou deploy por CLI).
- Política de operação inicial (quem é admin, quem cadastra, data de início do controle, saldos de abertura).

---

## 8. Evidências (arquivos consultados)

- `fases.md`, `pendencias.md`, `PLANO_AGENCIA_MULTI_ARTISTA.md`
- `docs/produto/publicacao.md`, `docs/produto/checkup-uso-real.md`, `docs/produto/decisoes-bloco-a.md`
- `package.json`, `pnpm-workspace.yaml`, `vercel.json`, `.env.example`
- `packages/db/package.json`, `packages/db/src/migrar.ts`, `packages/db/migrations/*`
- `apps/web/package.json`, rotas em `apps/web/src/app/(app)` e `apps/web/src/app/api/*`
