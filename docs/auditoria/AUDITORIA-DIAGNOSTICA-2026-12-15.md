# AUDITORIA DIAGNÓSTICA — DJ BOSS SISTEMA (somente leitura, 2026-12-15)

> Método: leitura de disco nas **duas cópias** (`Desktop\DJ Boss Sistema` e `0_Dev\DJ Boss Sistema`), `pendencias.md`, `CLAUDE.md`, `fases.md`, `AUDITORIA-DJ-BOSS-SISTEMA.md` prévia, `vercel.json`, git log/status/remote. **Nenhum arquivo criado/editado; nenhum build/teste executado** — status de testes é o citado nos handoffs. Onde o disco contradiz o papel, vale o disco (indicado).

---

## 1. CONTEXTO E OBJETIVO DESTA ABA / FRENTE

**O que é:** sistema único de gestão da operação artística/agência do DJ Boss (PWA responsiva) — financeiro (PJ/PF, bancos, conciliação, cupom/OCR), CRM/funil, eventos/agenda, produção (ficha/roteiro), simulador, relatórios/DRE e assistente IA, com auditoria imutável e permissões por escopo. Stack: monorepo npm workspaces, Next.js 16 + React 19 + Tailwind 4 em `apps/web`, domínio em `packages/{core,db,crm,eventos,financeiro,producao,relatorios,simulador,assistente}`, Postgres/Supabase + Drizzle. Regras permanentes (`CLAUDE.md` do projeto): pt-BR, datas `DD/MM - Nome`, **dinheiro em centavos inteiros/decimal exato (nunca float)**, segredos só em `.env`, **dados fictícios em dev**, ordem das fases, decisão do dono só via `pendencias.md`.

**Status: EM ANDAMENTO AVANÇADO, porém TRAVADO ADMINISTRATIVAMENTE.** O código das Fases 0–8 está substancialmente implementado (typecheck/build/testes verdes em 2026-12-09, segundo handoff — não revalidados hoje). O que trava não é código: é **(a)** qual cópia é a canônica, **(b)** árvore suja não commitada na cópia antiga, **(c)** publicação adiada por decisão do dono (item 42), **(d)** regras "padrão até o dono decidir" ainda abertas.

**Compactar/encerrar nesta aba:** esta auditoria deve **substituir** as fontes concorrentes de verdade sobre o estado do projeto — `AUDITORIA-DJ-BOSS-SISTEMA.md` (Desktop, preliminar e curta), `AUDITORIA_SISTEMA_DJBOSS.md` (0_Dev), `checkup-uso-real.md`, `fase-pronto-para-uso-real.md`, `resumo-geral.md`, `RESUMO_DJBOSS.txt`, `estrutura.txt` (só 0_Dev). Encerrar = declarar 1 cópia canônica + 1 `pendencias.md` vigente; o resto vira arquivo histórico. **Não encerrar ainda:** as Fases 3–5 do pivot multi-artista e a publicação.

---

## 2. INVENTÁRIO DE ARQUIVOS E MÓDULOS

### 2.1 Estrutura (idêntica nas duas cópias, exceto docs/wip)
| Camada | Conteúdo |
|---|---|
| `packages/` (9) | `core` (base), `db` (Drizzle schema/migrations/seed), `crm` (funil, Negociação), `eventos` (shows, agenda, System One), `financeiro` (lançamentos, bancos, conciliação, cupom, duplicados/pendências), `producao` (ficha de produção, roteiro do dia), `relatorios` (DRE, semanal, comissões), `simulador`, `assistente` |
| `apps/web/src/app/(app)/` | `assistente`, `configuracao`, `conta`, `crm` (+`funil`), `cupom`, `eventos`, `financeiro` (+`bancos`, `fechamento`, `lancamentos/[id]`, `novo`, `pendencias`, `repasse-artista`*, `sub-nav-agrupado`), `lixeira`, `pessoas`, `producao`, `relatorios`, `usuarios` |
| Rotas públicas | `/agenda/[token]`, `/ficha-grupo/[token]`, `/roteiro/[token]` (links sem login), `/lead`, `/entrar` (+`nova-senha`, `verificar`, `configurar-2fa`), `/configuracao-pendente` |
| API (`route.ts`) | `/api/avisos/enviar` + `/api/avisos/hoje`, `/api/bancos/sincronizar`, `/api/lixeira/limpar`, `/api/push/inscrever` |
| Crons (`vercel.json`) | lixeira 06:00 BRT (`0 9 * * *`), bancos 07:00 (`0 10`), avisos 08:00 (`0 11`) — **já agendados no arquivo**; dependem só de publicar + `CRON_SECRET` |
| Scripts raiz | `test` (vitest), `typecheck` (raiz + `@djboss/web`), `build`, `db:generate/migrate/migrate:producao/preparar:producao/seed` |

\* `repasse-artista/{acoes,page}.tsx` existe **só como untracked no Desktop** — é a Entrega da Fase 3 do pivot (item 45).

### 2.2 As duas cópias — divergência confirmada em disco
| | Desktop (`…\Desktop\DJ Boss Sistema`) | `C:\0_Dev\DJ Boss Sistema` |
|---|---|---|
| Branch | `bloco-c-extras` | `bloco-c-extras` (mesma) |
| HEAD | `ad712a6` — **13 commits à frente** do outro (`bloco0`→`bloco5`: pivot multi-artista Fases 1–5, repasses, DRE por artista, imposto por regime) | `9ce79e9` (recibo PDF, agenda, Google Agenda) |
| Remote | `origin` → `github.com/djboss-cristian/Sistema_dj_boss.git` ✅ | nenhum output (provavelmente sem remote ou mesmo repo — **confirmar**) |
| Árvore | Limpa exceto **6 untracked**: `.claude/launch.json`, `financeiro/repasse-artista/*` (2), `rascunhos/fase-8-bloco-b-assistente/*` (3) | Suja: **66 itens** = 31 modified, 31 untracked, 3 staged, 1 `MM` (`lancamentos/[id]/page.tsx`) |
| Docs exclusivos | `PLANO_AGENCIA_MULTI_ARTISTA.md`, `AUDITORIA-DJ-BOSS-SISTEMA.md` | `publicacao.md` (raiz; no Desktop está em `docs/produto/publicacao.md`), `fase-*-resumo.md` (×7), `decisoes-bloco-a.md`, `checkup-uso-real.md`, `REGISTRO_SESSAO.md`, `RESUMO_DJBOSS.txt`, `estrutura.txt` |
| `pendencias.md` | **Versão nova** (itens 1–46 com status de 10/12) | **Versão antiga** (pré-10/12; itens 2,3,4… ainda abertos) — divergem em ~todas as linhas de status |

### 2.3 Duplicidades, órfãos e acoplamentos
- **Duplicidade estrutural nº 1:** duas cópias completas do mesmo repo (mesma branch, histórias divergentes). O Desktop está à frente em código; a 0_Dev detém trabalho não commitado + docs de fase. Nenhuma das duas é "a completa".
- **Órfãos prováveis:** `rascunhos/fase-8-bloco-b-assistente/` (Desktop; provável duplicata de `packages/assistente` + `(app)/assistente` já em disco); `.claude/launch.json` (config local, não deveria ser versionada); pasta literalmente nomeada `(app` (sem fechamento) vista no `find` — artefato de worktree/sessão, inspecionar.
- **23 arquivos `plano-fase-*.md` + 15+ docs de resumo/checkup na raiz** — poluição de raiz que o próprio projeto já tentou endereçar ("organizar docs" no commit `6ea7d52`), sem consolidar de fato.
- **Acoplamentos críticos:** `packages/db` (schema Drizzle) é tocado por **todos** os domínios (pivot multi-artista mexeu em `pessoa`/`evento` = CRM+Eventos+Financeiro ao mesmo tempo); `financeiro` depende de escopo PJ/PF + `artistaId` (permissões por escopo, item 35/45); `relatorios` lê financeiro/eventos/crm; rotas `[token]` públicas dependem de `producao`/`eventos` sem sessão. Editar `db` sem migrar os três domínios quebra typecheck em cascata.
- **Conflito de nomenclatura permanente:** "DJ BOSS" = este Sistema (interno) ≠ Site oficial (`C:\CLAUDE\site-djboss`) ≠ Fan Club ≠ Crypto Intelligence. Qualquer comando/servidor na porta 3000 precisa dizer **qual** dos quatro.

---

## 3. O QUE FALTA (PENDÊNCIAS E LACUNAS)

### 🔴 Crítico / bloqueador
| Item | Falta | Pronto quando… |
|---|---|---|
| C-1 | **Cópia canônica indefinida** (Desktop 13 commits à frente × 0_Dev com 66 itens sujos) | Uma pasta declarada canônica; a outra arquivada (`_archive`) ou deletada com backup; `pendencias.md` da canônica = versão 10/12 |
| C-2 | **66 itens não commitados na 0_Dev** (incl. `MM` em `lancamentos/[id]/page.tsx` + staged parcial) | Tudo commitado em commits lógicos **ou** descartado conscientemente; `git status` limpo |
| C-3 | **6 untracked no Desktop** sem decisão (`repasse-artista` é feature real; `rascunhos/` provável lixo) | `repasse-artista` integrado+testado; `rascunhos/` e `.claude/` removidos ou gitignored |
| C-4 | **Publicação inexistente** (item 42): sem Supabase Pro SP, sem `.env.producao.local`, sem domínio, sem `CRON_SECRET` | `publicacao.md` executado até o fim; crons `/api/lixeira/limpar`, `/api/avisos/enviar`, `/api/bancos/sincronizar` respondendo em produção |
| C-5 | **Build OpenNext/Cloudflare bloqueado no Windows** (symlink `EPERM`) | Build `.open-next/` verde em Developer Mode/WSL/CI |
| C-6 | **Chaves reais ausentes** (VAPID, Pluggy, Inter, Sicredi, Turnstile, Anthropic — placeholders) | Cada integração testada ponta-a-ponta **ou** explicitamente adiada com a tela mostrando o aviso (hoje já mostra p/ Pluggy) |
| C-7 | **Parecer jurídico** (item 11) + possível **dado real no banco de dev** (item 41) | Parecer obtido; dev sanitizado p/ fictícios (ou "Zerar dados" da Fase 5) **antes** de qualquer importação real |

### 🟠 Funcional / integração
| Item | Falta | Pronto quando… |
|---|---|---|
| F-1 | Pivot multi-artista Fases 3–5 (item 45): repasse (F3, código no Desktop), financeiro PF p/ vendedor (F4), telas de artista/seleção/relatório (F5) | `repasse-artista` commitado e testado; vendedor acessa só `pessoal_pf`; DRE filtra por artista/regime |
| F-2 | Widget Pluggy Connect na tela (hoje cola-se o id do item em Financeiro›Bancos) | Autorização Pluggy pela UI, sem colar id |
| F-3 | Trava de concorrência anti-dupla-importação System One **provada em Postgres real** (item 26; PGlite é sequencial) | Teste concorrente contra Supabase local/produção |
| F-4 | Regras "padrão até o dono decidir" (itens 24, 25, 29, 32, 34, 36, 37, 39 + 31) | Cada regra confirmada/alterada pelo dono e removida do `pendencias.md` como aberta |
| F-5 | Dados reais de abertura (item 40): perfis, pessoas, saldos, data de início | Wizard onboarding + "Zerar dados" (Fase 5 do plano) funcionando |

### 🟡 Melhoria / acabamento
| Item | Falta | Pronto quando… |
|---|---|---|
| M-1 | Raiz com 40+ `.md` de plano/resumo/checkup | Docs movidos p/ `docs/`; raiz só com `CLAUDE.md`, `fases.md`, `pendencias.md`, `publicacao.md` |
| M-2 | Editar rateio salvo / renomear-arquivar centro de custo (item 40d) | Implementado ou adiado formalmente |
| M-3 | Revisão LGPD completa pré-publicação (item 41) | Checklist LGPD assinado no `publicacao.md` |
| M-4 | 103 arquivos de teste existem — **zero revalidação hoje** (números são de 09/12) | `npm run typecheck && npm run test && npm run build` verdes com saída registrada na cópia canônica |

---

## 4. HISTÓRICO DE ERROS E SOLUÇÕES

| # | Sintoma / onde | Causa raiz | Solução / workaround | Status |
|---|---|---|---|---|
| E-1 | `preview_start` falhou: porta 3000 ocupada (PID 11120, servidor de outra sessão) | Preview não derruba/assume servidor externo | Abrir `localhost:3000` no navegador padrão; **nunca** subir 2ª instância na 3000 | Resolvido (contorno); risco persiste — hoje nenhuma porta monitorada estava em escuta |
| E-2 | Inspeção visual impossível (`preview_list` vazio) | Servidor externo à sessão | Validação mínima via HTTP 200 | Parcial |
| E-3 | Build OpenNext Cloudflare: `EPERM` ao criar symlinks no Windows | Restrição de permissão p/ symlink sem Developer Mode | Developer Mode **ou** WSL/Linux/CI | **Pendente** (bloqueia deploy Cloudflare) |
| E-4 | Falso positivo no teste de CPF (`listas-pessoas.test.ts`): regex casou trecho de UUID | Regex sem os 2 dígitos finais (`/\d{3}\.?\d{3}\.?\d{3}/`) | `…-?\d{2}` no fim | Resolvido e validado (09/12) |
| E-5 | Confusão inicial DJ Boss Sistema × Crypto Intelligence AI (instalações no repo errado) | Troca de contexto entre sessões | Foco reorientado; sem impacto no código do DJ Boss | Resolvido — **risco recorrente** (ver C-1/nomenclatura) |
| E-6 | `CryptoMindEntryModel` duplicado quebrava import no Crypto (projeto vizinho, registrado nesta aba à época) | Tabela definida em 2 módulos | Não corrigido aqui; hoje `grep` no Crypto mostra definição única — **não revalidado por teste** | Precisa validar (fora do escopo DJ Boss, mas rastreado no Mestre) |
| E-7 | Tela Pluggy sem chaves: aviso "chaves faltando", janela de autorização nunca testada | `PLUGGY_CLIENT_ID/SECRET` ausentes (itens 15/27) | Sandbox + colar id do item em Financeiro›Bancos | Parcial (item 8/15/27 abertos) |
| E-8 | Migração/importação System One com erro de prévia (3 de 82 linhas: 1 confirmado sem cachê, 2 vazias) | Dados de origem incompletos | Regras item 25 (cidade "A definir", UF vazia p/ país estrangeiro, descartar contatos) | Parcial — importação real segue bloqueada pelo parecer (item 11) |
| E-9 | `taskkill` no Git Bash falhou ao encerrar processo da porta 3000 | Interpretação de caminho/flag Windows no Git Bash | Encerrar pelo PowerShell/Terminal Windows | Resolvido (procedimento) |
| E-10 | Falso-positivo de "banco de dev com dados reais" (item 41) | Amostra importada em dev pode ser real | Regra: só fictícios em dev; sanitizar/Zerar dados antes de publicar | **Pendente — verificar** |

---

## 5. CONSOLIDAÇÃO PARA UNIFICAÇÃO DO SISTEMA

**O que unificar/padronizar:** (1) **uma cópia só** — recomendo o **Desktop como canônica** (13 commits à frente, tem remote, `pendencias.md` atual, árvore quase limpa), absorvendo antes os docs exclusivos da 0_Dev (`publicacao.md` já está em `docs/produto/` no Desktop — conferir conteúdo) e descartando/resolvendo os 66 itens sujos da 0_Dev conscientemente; (2) **um `pendencias.md`** (versão 10/12 do Desktop já é a vigente — itens 1–46); (3) raiz limpa: planos/resumos → `docs/historico/`; (4) `.claude/` e `rascunhos/` fora do git (`.gitignore`).

**O que descartar:** a cópia `0_Dev` após absorção (backup zip antes); `rascunhos/fase-8-bloco-b-assistente/` (duplica `packages/assistente`); `RESUMO_DJBOSS.txt`/`estrutura.txt`/`fase-*-resumo.md` como fontes de verdade (vira histórico); a pasta `(app` órfã, se confirmada como artefato.

**Ordem prática (1 aba por etapa, sem paralelismo de edição):**
1. Decidir canônica (**Desktop**) → backup zip da 0_Dev → resolver os 66 itens da 0_Dev (commitar no Desktop se couber, descartar o resto com registro).
2. Commitar `repasse-artista` + testes (Fase 3 do pivot); remover `rascunhos/`/`.claude/` do untracked.
3. Revalidar na canônica: `typecheck && test && build` com saída real (fecha M-4).
4. Limpar raiz (40+ `.md` → `docs/`), atualizar `fases.md` com o estado real do pivot.
5. Sanitizar dev (E-10/C-7) → só então destravar publicação (Developer Mode/CI p/ OpenNext → Supabase Pro SP → `.env.producao.local` → chaves → crons).
6. Fechar esta frente: handoff único novo substituindo `AUDITORIA-*` e `checkup-*.md`.

**❌ Não fazer em paralelo:** editar as duas cópias; commitar na 0_Dev "só mais uma coisinha"; rodar deploy antes do passo 3; importar dado real antes do parecer.

### O que falta visibilidade (colar/inspecionar na próxima etapa — não inventado aqui)
- `git remote -v` completo da 0_Dev e se ela compartilha o mesmo `origin` (afeta o passo 1).
- Conteúdo dos 66 itens da 0_Dev item a item (staged × modified × untracked) — só listei contagens.
- Se a pasta `(app` é artefato real ou erro de leitura do `find`.
- `publicacao.md` da 0_Dev × `docs/produto/publicacao.md` do Desktop: são o mesmo documento?
- Estado real do banco de dev: há dado que parece real? (exige query, fora desta auditoria somente-leitura de arquivos)
- Saída atual de `typecheck/test/build` — **não executados hoje por instrução expressa**; números citados são de 2026-12-09.

---

**Resumo de 3 linhas:** o DJ Boss Sistema está funcionalmente avançado (Fases 0–8 + pivot multi-artista Fases 1–5 em código), travado por administração, não por código — duas cópias divergentes, 72 arquivos não commitados somados, publicação e parecer jurídico pendentes. A unificação é um trabalho de **1–2 sessões de consolidação** (canônica + limpeza + revalidação), não de reescrita.
