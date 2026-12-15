# Plano — CRM da Agência Multi-Artista (DJ Boss Sistema)

**Dono:** Christian André (DJ Boss) · **Data:** 10/12/2026
**Base:** item 45 de pendencias.md + decisões do dono nesta sessão.

---

## 0. Visão

O sistema deixa de ser "para um artista (você)" e passa a ser **CRM da agência**, com:
- Vários artistas cadastrados (cada um com regime tributário próprio).
- Vários usuários (você como admin, vendedores, empresários/assessores).
- Financeiro por escopo (`pj` da agência + `pf` pessoal de cada usuário).
- Divisão de lucros/repasse por contrato do artista, não percentual fixo global.
- Opção de zerar dados para começar do zero quando o projeto estiver 100%.

O que **não muda**: caixa PJ único da agência, auditoria imutável, valores em centavos, nada excluído fisicamente, vendedor não acessa Financeiro PJ da agência.

---

## 1. Decisões do dono (já fechadas, não reabrir)

| # | Decisão | Fonte |
|---|---|---|
| 2 | Número de shows por mês varia muito (12-15 em alta, 3 em janeiro). O sistema **informa** quantos shows tem por mês (dashboard/relatório), não assume média. | Dono, 10/12/2026 |
| 3 | Regime tributário cadastrado por artista individualmente. Todos os aplicáveis (MEI, Simples, Presumido, Real) disponíveis na escolha. | Dono, 10/12/2026 |
| 4 | Faturamento real de 2026 não existe (não foi anotado). Desconsiderar. Começa a valer a partir do uso real. | Dono, 10/12/2026 |
| 5 | Contador, internet, Starlink, operadora = despesas comuns, não pendências. | Dono, 10/12/2026 |
| 6 | Pró-labore ainda não definido. | Dono, 10/12/2026 |
| 7 | Reserva empresarial = função, não pendência. Usuário escolhe onde criar (caixa PJ, Inter, etc.). Cada artista também pode ter reserva própria. | Dono, 10/12/2026 |
| 8 | Open Finance: pendência real. Precisa escolher agregador e ensinar a conectar. | Dono, 10/12/2026 |
| 9 | Colaborador de R$ 2.500 / responsável financeiro = despesa normal, cadastrar do zero. | Dono, 10/12/2026 |
| 10 | Modelo de contrato: pendência, mas não bloqueante. Se não tiver, não gera contrato, mas o resto funciona. | Dono, 10/12/2026 |
| 14 | Riders (camarim, técnico, efeitos), room list, flight list: não é pendência. Fácil resolver depois em Configuração. | Dono, 10/12/2026 |
| 21 | Categorias PJ/PF: usar inteligência para sugerir quais merecem estar em cada escopo. | Dono, 10/12/2026 |
| 22 | Pós-venda: regra por sugestão (60 dias), não bloqueante. | Dono, 10/12/2026 |
| 23 | Contrato também em PDF (além de .docx). | Dono, 10/12/2026 |
| 24 | Importação System One: pendência, mas não bloqueante. | Dono, 10/12/2026 |
| 35 | Vendedor não acessa Financeiro PJ da agência (mantido). Mas ganha Financeiro PF (pessoal). | Dono + item 45 |
| 38 | Imóvel = despesa comum. Não é pendência. Tratar como despesa fixa normal. | Dono, 10/12/2026 |
| 40 | Ao final do projeto: opção de zerar dados e começar do zero, com seed sugerido (nome, etc.). Cadastro inicial com wizard ("Olá, tudo bem? Qual seu nome?"). Possibilidade de convidar outras pessoas. | Dono, 10/12/2026 |
| 44B | Cadastro de Empresário/Sócio = reuso de `pessoa` + `funcao`. Investimento = dinheiro e/ou bens. Participação por contrato (`percentualAgencia`). Incide sobre o que o contrato definir. Vários sócios com % diferentes. Pagamento = lançamento auditável. DRE filtrado por artista serve. | Dono + item 45 |
| 45 | Pivot completo para CRM da agência multi-artista. | Dono, 10/12/2026 |

---

## 2. O que NÃO é mais pendência (resolvido/riscado)

- **Item 2** (número médio de shows): substituído por "sistema informa quantos shows por mês".
- **Item 4** (faturamento real 2026): desconsiderado.
- **Item 5** (contador, internet, Starlink, operadora): despesa comum.
- **Item 9** (colaborador R$ 2.500): despesa normal.
- **Item 12** (skills instaladas): riscado.
- **Item 13** (logo): já resolvido.
- **Item 14** (riders): não é pendência.
- **Item 21** (categorias PJ/PF): resolvido por inteligência do sistema.
- **Item 22** (pós-venda): sugestão, não regra.
- **Item 38** (imóvel): despesa comum.

---

## 3. Pendências reais que permanecem

| # | Pendência | Status |
|---|---|---|
| 8 | Escolher agregador de Open Finance e ensinar a conectar | Aberta |
| 10 | Modelo de contrato (.docx e .pdf) | Aberta (não bloqueante) |
| 11 | Parecer jurídico sobre dados da agência | Aberta (bloqueia importação real) |
| 15 | Pluggy: criar conta e configurar chaves | Aberta |
| 16 | Inter Empresas: gerar integração | Aberta |
| 17 | Sicredi PJ: confirmar endereços da API | Aberta |
| 18 | Viacredi: confirmar exportação OFX | Aberta |
| 19 | Notificações push: gerar chaves VAPID e agendar cron | Aberta |
| 20 | Supabase: redirect URLs para "esqueci minha senha" | Aberta |
| 24 | Importação System One: regras e parecer jurídico | Aberta (não bloqueante) |
| 27 | Pluggy: testar com chaves reais | Aberta |
| 28 | Busca diária de movimentos: agendar cron | Aberta |
| 30 | Extrato CSV: testar com extratos reais | Aberta |
| 40 | Publicação: Supabase Pro, .env, repo, domínio | Aberta |
| 42 | Publicação completa | Aberta |
| 43 | Bloco B (automação): decisões por padrão, confirmar | Aberta (não bloqueante) |
| 45 | Pivot multi-artista: implementação (fases abaixo) | Em andamento |

---

## 4. Fases de implementação

### Fase 1 — Schema multi-artista (prioridade máxima)
**Objetivo:** preparar o banco para múltiplos artistas e regimes tributários.

1. Criar enum `regime_tributario` (mei, simples_nacional, lucro_presumido, lucro_real).
2. Adicionar em `pessoa`: `regimeTributario`, `documento` (CNPJ/CPF), `percentualAgencia` (basis points, ex. 2000 = 20%), `tipoPessoa` (artista, vendedor, equipe, socio).
3. Adicionar em `evento`: `artistaId` (FK para pessoa, nullable, default = dono).
4. Criar função "Artista" em `funcao` (seed).
5. Migration + seed com os 4 regimes.
6. Atualizar `pessoas.ts` e telas de cadastro.

**Dependência:** nenhuma (decisões já fechadas).
**Arquivos:** `packages/db/src/schema.ts`, migration, `packages/core/src/pessoas.ts`, telas de pessoas.

### Fase 2 — Imposto por regime + filtro artista no DRE
**Objetivo:** cálculo de imposto parametrizado e DRE filtrável.

1. Criar `packages/financeiro/src/imposto.ts` com função `calcularImposto(regime, baseCentavos)` → impostoCentavos.
2. Atualizar `packages/relatorios/src/dre-investidor.ts` para aceitar filtro `artistaId` e `regime`.
3. Atualizar tela de DRE para filtro por artista.

**Dependência:** Fase 1.
**Arquivos:** novo `imposto.ts`, `dre-investidor.ts`, tela DRE.

### Fase 3 — Repasse/divisão de lucros
**Objetivo:** lançamento auditável de repasse agência→artista.

1. Adicionar tipo `transferencia` em lançamento (ou reusar despesa com categoria "Repasse a Artista").
2. Criar função `registrarRepasse(db, acesso, { artistaId, valorCentavos, percentual, data, descricao })`.
3. Tela de repasse por artista (no grupo Financeiro).
4. Relatório de repasses por período.

**Dependência:** Fase 1.
**Arquivos:** `packages/financeiro/src/repasses.ts` (já existe, estender), tela nova.

### Fase 4 — Financeiro PF para vendedor
**Objetivo:** vendedor acessa financeiro pessoal (pf), não o PJ da agência.

1. Ajustar `exigirModulo('financeiro')` para permitir vendedor no escopo `pf`.
2. Habilitar abas financeiras (lançamentos, categorias, contas) no escopo `pf` para vendedor.
3. Bloquear acesso ao escopo `pj` para vendedor (já existe via item 35, manter).
4. Permissões por artista no PJ: vendedor vê shows da própria carteira (já existe parcialmente).

**Dependência:** nenhuma (reusa infraestrutura existente).
**Arquivos:** `apps/web/src/lib/sessao.ts`, `apps/web/src/app/(app)/financeiro/*`.

### Fase 5 — Cadastro de artista + onboarding
**Objetivo:** fluxo completo de cadastro de artista e onboarding inicial.

1. Tela de cadastro de artista (nome, documento, regime, percentual agência, Pix, etc.).
2. Fluxo de convite: artista recebe link de convite, se cadastra com wizard ("Olá! Qual seu nome? Qual seu regime tributário?").
3. Seleção de artista ativo (dropdown no header quando houver mais de um).
4. Opção "Zerar dados" (admin only) que limpa lançamentos/shows e re-seed com dados de exemplo.
5. Seed inicial com dados fictícios sugeridos (categorias, funções, etc.).

**Dependência:** Fase 1.
**Arquivos:** telas de pessoas, componente de convite, seed script.

### Fase 6 — Categorias inteligentes PJ/PF (item 21)
**Objetivo:** sistema sugere quais categorias merecem estar em cada escopo.

1. Analisar categorias existentes e classificar (pj, pf, ambos).
2. Ao criar categoria, sugerir escopo baseado no nome/tipo.
3. Tela de revisão de categorias por escopo.

**Dependência:** nenhuma.
**Arquivos:** `packages/financeiro/src/categorias.ts`, tela de categorias.

### Fase 7 — Open Finance (item 8)
**Objetivo:** escolher agregador e implementar conexão.

1. Pesquisar e escolher agregador (Pluggy vs outros).
2. Implementar widget de autorização (Pluggy Connect ou equivalente).
3. Testar com contas reais.
4. Agendar busca diária.

**Dependência:** nenhuma (mas é a mais demorada).
**Arquivos:** `packages/financeiro/src/bancos.ts` (ou equivalente), telas de bancos.

### Fase 8 — Publicação + LGPD (itens 40, 42, 43)
**Objetivo:** colocar online e revisar LGPD.

1. Supabase Pro + projeto em São Paulo.
2. .env.producao.local + Vercel + domínio.
3. Revisão LGPD (auditoria, Pix em observações, ficha de produção com pessoa apagada).
4. Agendar crons (lixeira, avisos, sincronização bancária).

**Dependência:** todas as fases anteriores.
**Arquivos:** `publicacao.md`, `pendencias.md`.

---

## 5. O que NÃO entra nesta entrega

- Não criar tabela de holerite/folha paralela (já decidido).
- Não mexer no DRE existente além de adicionar filtro.
- Não alterar permissões do vendedor no PJ (mantido bloqueado).
- Não implementar Open Finance antes de escolher o agregador.

---

## 6. Próximo passo

Iniciar **Fase 1** (schema multi-artista): enum `regime_tributario`, campos em `pessoa`, `artistaId` em `evento`, migration + seed.

Aprovação do dono necessária antes de cada fase.
