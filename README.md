# DJ Boss Sistema

Fonte única de verdade do progresso. Atualizado a cada avanço, fechamento de fase ou bloqueio.
Última atualização: 2026-12-17

Legenda de status: `TODO` não iniciada · `WIP` em andamento · `BLOCKED` esperando humano · `DONE` concluída · `CUT` fora do escopo

---

## 1. Resumo executivo

| Campo | Valor |
|---|---|
| Projeto | DJ Boss Sistema — gestão da operação artística (agência multi-artista) |
| Objetivo | Organizar financeiro, CRM, shows, produção e relatórios da agência numa PWA única e auditável |
| Fase atual | **Publicação** (concluir) e **Fase 09** (extras) |
| Progresso geral | **~74%** (média das 11 frentes; 9 fases principais em ~89%) |
| Fases concluídas | 7 de 9 fases principais (`DONE`) + 5 frentes paralelas |
| Bloqueios abertos | 1 (chaves e contratos externos) |
| Pendências manuais | 7 |
| Erros não resolvidos | 1 (senha do banco no `.env.local` de dev recusada pelo Postgres) |
| Última mudança relevante | 2026-12-17 |

---

## 2. Índice de fases

| Fase | Documento | Status | Data | % | Observação / evidência |
|---|---|---|---|---|---|
| 00 | [plano-fase-0](plano-fase-0.md) | DONE | 02/12 | 100% | Plano por fase, stack, nuvem e modelo de dados aprovados |
| 01 | [fases.md](fases.md) | DONE | 02/12 | 100% | Login com 2FA, permissões por módulo, carteiras, temas, PWA, caixas/contas/cartões |
| 02 | [plano-fase-2](plano-fase-2.md) | DONE | 02/12 | 100% | Lançamentos, despesas fixas, fatura, fluxo de caixa, orçamento, configuração |
| 03 | [plano-fase-3](plano-fase-3.md) | DONE | 02/12 | 100% | Eventos, agenda, status verde/amarelo, dobras, margem, comissão, repasses |
| 04 | [plano-fase-4](plano-fase-4.md) | DONE | 03/12 | 100% | Ficha do evento, checklists, anexos, WhatsApp/Waze, PDF e DOCX |
| 05 | [plano-fase-5](plano-fase-5.md) | DONE | 03/12 | 100% | CRM, contratos, simulador, funil, holds, parcelas, pós-venda, reativação |
| 06 | [plano-fase-6](plano-fase-6.md) | WIP | 17/12 | 80% | System One com prévia e Open Finance codificado; integrações bancárias ainda sem chaves reais |
| 07 | [plano-fase-7](plano-fase-7.md) | DONE | 03/12 | 100% | Relatórios diários/semanais/mensais, dívidas, consórcio, exportações, DRE |
| 08 | [plano-fase-8](plano-fase-8.md) | DONE | 03/12 | 100% | Assistente com IA: filtros em linguagem natural, limites, histórico só admin |
| 09 | [fases.md](fases.md) | WIP | 17/12 | 70% | Automação de WhatsApp/Instagram no pacote CRM (com testes), Inter PJ, tela de Mensagens (`/crm/mensagens`). Falta mais bancos; chaves reais dependem do dono |

**Frentes paralelas:**

| Frente | Documento | Status | % | Observação |
|---|---|---|---|---|
| Pivot multi-artista | [PLANO_AGENCIA_MULTI_ARTISTA](PLANO_AGENCIA_MULTI_ARTISTA.md) | DONE | 100% | Schema, imposto por regime, DRE por artista, repasse, PF do vendedor, seletor de artista, convite e "Zerar dados" com testes |
| Saúde Financeira e Score | [fases.md](fases.md) | WIP | 60% | Score PF/PJ, histórico, indicadores e planos do Cloud (`/financeiro/saude-financeira`, migração 0051, 16 testes). Integração Serasa pendente de contrato |
| Bloco A (pronto para uso real) | [pendencias.md](pendencias.md) | DONE | 100% | Revisão de LGPD, permissões, regras confirmadas |
| Bloco B (automação) | [pendencias.md](pendencias.md) | DONE | 100% | Cupom com IA, conciliação, reembolso, adiantamentos |
| Bloco C (extras aprovados) | [pendencias.md](pendencias.md) | DONE | 100% | Migração 0043, branch `bloco-c-extras` |
| Funcionário e Empresário | [PLANO_FUNCIONARIOS_E_EMPRESARIO](docs/planos/PLANO_FUNCIONARIOS_E_EMPRESARIO.md) | DONE | 100% | Pagamento de funcionário com testes; cadastro de Sócio/Empresário; participação por artista |
| Publicação | [publicacao.md](docs/produto/publicacao.md) | WIP | 70% | App no ar em `sistema-dj-boss.vercel.app`; faltam migrações no banco de produção, domínio e chaves |

### 2.1 Resumo de conclusão por fase

| Frente | Entregáveis | Concluídos | % | Status |
|---|---|---|---|---|
| 00 Plano | 4 | 4 | 100% | DONE |
| 01 Base e acesso | 8 | 8 | 100% | DONE |
| 02 Financeiro | 7 | 7 | 100% | DONE |
| 03 Eventos e agenda | 7 | 7 | 100% | DONE |
| 04 Produção | 7 | 7 | 100% | DONE |
| 05 CRM, contratos e simulador | 12 | 12 | 100% | DONE |
| 06 Importações | 10 | 8 | 80% | WIP |
| 07 Relatórios | 6 | 6 | 100% | DONE |
| 08 Assistente com IA | 4 | 4 | 100% | DONE |
| 09 Posterior (extras) | 10 | 7 | 70% | WIP |
| Pivot multi-artista | 6 | 6 | 100% | DONE |
| Saúde Financeira e Score | 5 | 3 | 60% | WIP |
| Publicação | 10 | 7 | 70% | WIP |
| **GERAL** | **96** | **78** | **~74%** | |

Base: entregáveis de cada frente no documento dela; % = concluídos com evidência / total. Média simples das frentes. Atualizar esta tabela SEMPRE que qualquer frente mudar.

### 2.2 Bloco visual

```
F00 Plano              ██████████ 100%  DONE
F01 Base e acesso      ██████████ 100%  DONE
F02 Financeiro         ██████████ 100%  DONE
F03 Eventos e agenda   ██████████ 100%  DONE
F04 Produção           ██████████ 100%  DONE
F05 CRM/contratos      ██████████ 100%  DONE
F06 Importações        ████████░░  80%  WIP
F07 Relatórios         ██████████ 100%  DONE
F08 Assistente IA      ██████████ 100%  DONE
F09 Extras             ███████░░░  70%  WIP
Pivot multi-artista    ██████████ 100%  DONE
Saúde/Score            ██████░░░░  60%  WIP
Publicação             ███████░░░  70%  WIP
──────────────────────────────────────────────
GERAL                  ███████░░░  ~74%
```

---

## 3. Fase atual

**09** (extras) e **Publicação** (concluir). O pivot multi-artista e o módulo de Saúde Financeira seguem em paralelo.

- Objetivo da Fase 09: WhatsApp/Instagram automáticos (API oficial), integração bancária ampliada.
- Já feito: `automacao.ts` no CRM (WhatsApp Cloud + Instagram, com testes), Inter PJ com testes, tela Mensagens do CRM (modelo → texto → envio registrado + link do WhatsApp).
- Falta: mais bancos além de Inter PJ; chaves reais (WhatsApp/Instagram, bancos).
- Bloqueio: chaves e contratos externos dependem do dono.

---

## 4. Regra de avanço

Nenhuma fase começa `WIP` se a anterior não estiver `DONE`, salvo autorização explícita do operador registrada aqui.

> **Autorização (10/12/2026):** o dono autorizou o pivot multi-artista e o módulo de Saúde Financeira em paralelo às fases numeradas.

---

## 5. Pendências manuais (só o humano resolve)

| # | Pendência | Onde | Por que é manual | Impacto se não fizer | Status |
|---|---|---|---|---|---|
| 1 | Rodar `npm run db:migrate:producao` (com `DATABASE_HOST_IP`) | Terminal | Rede do dono sem rota IPv6 | Migrações 0046+ ausentes no banco de produção | ABERTO |
| 2 | Configurar `sistema.djboss.com.br` (CNAME + Vercel) | DNS / Vercel | Exige acesso do dono | App fica no domínio temporário da Vercel | ABERTO |
| 3 | Atualizar Site URL / Redirect URLs no Supabase | Painel Supabase | Exige login do dono | "Esqueci minha senha" quebra no domínio final | ABERTO |
| 4 | Cadastrar `CRON_SECRET` e chaves VAPID na Vercel | Painel Vercel | Segredos do dono | Rotinas diárias e push não funcionam | ABERTO |
| 5 | Chaves reais: Pluggy, Inter Empresas, Sicredi PJ, Turnstile, Anthropic, Resend | Painéis dos provedores | Segredos do dono | Integrações ficam desligadas (modo manual) | ABERTO |
| 6 | Serasa Experian: avaliar/contratar integração oficial do score | Contrato | Comercial/jurídico | Score segue só manual/documental | ABERTO |
| 7 | Parecer jurídico antes de importar dados reais do System One | Jurídico | Decisão externa | Importação limitada a dados fictícios | ABERTO |

---

## 6. Erros e riscos não resolvidos

| # | Problema | Severidade | Evidência | Tentativas | Próximo passo |
|---|---|---|---|---|---|
| 1 | Login em dev falha: `password authentication failed for user "postgres"` (28P01) | Média | Teste direto da `DATABASE_URL` do `apps/web/.env.local` | Conferi o arquivo: data antiga (10/12); `.env.producao.local` conecta | Copiar a URL correta do Supabase para o `.env.local` |

---

## 7. Decisões (ADR resumido)

| # | Decisão | Motivo | Data |
|---|---|---|---|
| 1 | Uma aplicação PWA responsiva, multi-artista | Operação única da agência | 2026-12 |
| 2 | Valores em centavos; nada apagado fisicamente (lixeira com auditoria) | Registro financeiro confiável | 2026-12 |
| 3 | PJ e PF totalmente separados; consolidado só quando pedido | Evitar misturar pessoal e empresa | 2026-12 |
| 4 | Serasa Score só do próprio titular, PF e PJ separados; IA não prevê a fórmula | Privacidade e honestidade da análise | 2026-12-17 |
| 8 | Integração com a Serasa só com API oficial (sem scraping, sem guardar senha) | Segurança e LGPD | 2026-12-17 |

---

## 8. Histórico de atualizações

| Data | Fase | O que mudou | % da fase | % geral após |
|---|---|---|---|---|
| 2026-12-17 | 09 | Tela Mensagens do CRM + `prepararEnvio` testada | 45% → 70% | ~73% |
| 2026-12-17 | Saúde/Score | Novo módulo (migração 0051, tela, 16 testes), commit 2f3fb03 | 0% → 60% | ~74% |
| 2026-12-17 | README | README raiz criado no formato v2 | — | ~74% |

---

## 9. Próximos passos sugeridos

1. Corrigir a `DATABASE_URL` do `.env.local` (senha do banco) para voltar a abrir o app em dev.
2. Aplicar as migrações pendentes no banco de produção e configurar o domínio.
3. Contratar/avaliar a integração oficial da Serasa e as demais chaves reais.

---

## Fechamento

- **Progresso geral:** ~74%
- **Por fase:** F00 100% · F01 100% · F02 100% · F03 100% · F04 100% · F05 100% · F06 80% · F07 100% · F08 100% · F09 70% · Pivot 100% · Saúde/Score 60% · Publicação 70%
- **Pendências manuais:** 7
- **Erros não resolvidos:** 1
- **Base de evidência (17/12/2026):** 86 telas, 52 migrações, 123 arquivos de teste, 1.250 testes passando, typecheck limpo; branch `bloco-c-extras`.
