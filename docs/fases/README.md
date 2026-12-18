# Índice de Fases

Fonte única de verdade do progresso do DJ Boss Sistema. Atualizado a cada avanço real.

Legenda: `TODO` não iniciada · `WIP` em andamento · `BLOCKED` esperando humano · `DONE` concluída

O que conta como `DONE`: implementado, com testes passando e critério de pronto do `fases.md` atingido.
Percentual baseado em evidência (código, migração, teste). Sem evidência, não conta.

| Fase | Documento | Status | % | Observação |
|---|---|---|---|---|
| 00 | [plano-fase-0](../../plano-fase-0.md) | DONE | 100% | Plano por fase, stack, nuvem e modelo de dados aprovados |
| 01 | [fases.md](../../fases.md) | DONE | 100% | Login com 2FA, permissões por módulo, carteiras, tema claro/escuro, PWA, caixas/contas/cartões |
| 02 | [plano-fase-2](../../plano-fase-2.md) | DONE | 100% | Lançamentos, despesas fixas, fatura, fluxo de caixa, orçamento, configuração |
| 03 | [plano-fase-3](../../plano-fase-3.md) | DONE | 100% | Eventos, agenda, status verde/amarelo, dobras, margem, comissão, repasses |
| 04 | [plano-fase-4](../../plano-fase-4.md) | DONE | 100% | Ficha do evento, checklists, anexos, WhatsApp/Waze, PDF e DOCX |
| 05 | [plano-fase-5](../../plano-fase-5.md) | DONE | 100% | CRM, contratos, simulador, funil, holds, parcelas, pós-venda, reativação |
| 06 | [plano-fase-6](../../plano-fase-6.md) | WIP | 80% | System One com prévia e Open Finance codificado; integrações bancárias ainda sem chaves reais |
| 07 | [plano-fase-7](../../plano-fase-7.md) | DONE | 100% | Relatórios diários/semanais/mensais, dívidas, consórcio, exportações, DRE |
| 08 | [plano-fase-8](../../plano-fase-8.md) | DONE | 100% | Assistente com IA: filtros em linguagem natural, limites, histórico só admin |
| 09 | [fases.md](../../fases.md) | WIP | 70% | Extras do Bloco C feitos; envio automático de WhatsApp e Instagram (pacote CRM, com testes), testes da integração Inter PJ e a tela de Mensagens do CRM (`/crm/mensagens`: modelo → texto preenchido → envio registrado na linha do tempo + WhatsApp pronto). Falta mais bancos. Chaves reais (WhatsApp/Instagram, bancos) dependem do dono |

**Trabalho paralelo às fases:**

| Frente | Documento | Status | % | Observação |
|---|---|---|---|---|
| Pivot multi-artista | [PLANO_AGENCIA_MULTI_ARTISTA](../../PLANO_AGENCIA_MULTI_ARTISTA.md) | DONE | 100% | Schema, imposto por regime, DRE por artista, repasse, PF do vendedor, seletor de artista, convite e "Zerar dados" com testes. Open Finance e publicação seguem como pendências do dono |
| Bloco A (pronto para uso real) | [pendencias.md](../../pendencias.md) | DONE | 100% | Revisão de LGPD, permissões, regras confirmadas |
| Bloco B (automação) | [pendencias.md](../../pendencias.md) | DONE | 100% | Cupom com IA, conciliação, reembolso, adiantamentos |
| Bloco C (extras aprovados) | [pendencias.md](../../pendencias.md) | DONE | 100% | Migração 0043, branch `bloco-c-extras` |
| Funcionário e Empresário | [PLANO_FUNCIONARIOS_E_EMPRESARIO](../planos/PLANO_FUNCIONARIOS_E_EMPRESARIO.md) | DONE | 100% | Entrega A (pagamento de funcionário) com testes próprios; cadastro de Sócio/Empresário na ficha de pessoa, participação por artista via pivot multi-artista |
| Saúde Financeira e Score | [fases.md](../../fases.md) | WIP | 60% | Estrutura, histórico de score PF/PJ, indicadores mensais e planos de melhoria do Cloud implementados (`/financeiro/saude-financeira`, migração 0051, 16 testes). Integração oficial com a Serasa depende de contrato e aprovação do dono; hoje o registro é manual/por documento |
| Publicação | [publicacao.md](../produto/publicacao.md) | WIP | 70% | Banco de produção preparado e app no ar em `sistema-dj-boss.vercel.app`; faltam migrações 0046/0047 no banco de produção (bloqueada pela rede sem IPv6 do dono), domínio e chaves |
| Comando mestre (Open Finance) | [diagnóstico](../auditoria/2026-12-17-diagnostico-plataforma.md) | WIP | 60% | Fases 1–9 feitas: diagnóstico, política 1 PF + 1 PJ por titular (0048), solicitação e aprovação (0049), painel admin e aviso, adaptadores de provedor, retentativa controlada, resumo bancário e cenários de segurança. Faltam webhooks reais, widget de conexão e a prova com chaves da Pluggy |

## Fase atual

**Publicação** (concluir) e **Fase 09** (extras). O pivot multi-artista segue em paralelo.

## Regra de avanço

Nenhuma fase começa `WIP` se a anterior não estiver `DONE`, salvo autorização explícita do dono registrada aqui.

---

## Resumo geral

- **9 fases principais**: estimativa de **~89%** de média (Fase 0 a 9).
- **Incluindo as frentes paralelas**: **~74%** de média (11 frentes).
- Base: 85 telas, 24 rotas de API, 122 arquivos de teste, 1281 testes passando e typecheck limpo (18/12/2026). Build de produção OK.
- É uma estimativa por evidência, não uma contagem exata: fases sem critério de pronto mensurável pesam menos.

## Pendências manuais (dependem do dono)

- [x] ~~Rodar a migração de produção~~: feita em 17/12/2026 (`npm run db:migrate:producao`, "Migrações aplicadas").
- [x] ~~Supabase~~: projeto de produção, usuário do dono criado e configurações de login.
- [x] ~~Vercel~~: projeto publicado, `sistema-dj-boss.vercel.app` em Production e `app.djboss.com.br` adicionado.
- [x] ~~Chaves Pluggy, Anthropic, VAPID, CRON_SECRET e Turnstile~~: cadastradas (conferidas no `.env.local`; confirmar também na Vercel).
- [x] ~~Resend~~: envio implementado no código (chave só no ambiente; sem chave nada quebra). Cadastrar `RESEND_API_KEY` e `EMAIL_REMETENTE` na Vercel e fazer Redeploy.
- [ ] `app.djboss.com.br`: criar o registro DNS (CNAME `app` → `cname.vercel-dns.com`). Bloqueado: a zona do Registro.br está em transição de servidores DNS. Depois, atualizar Site URL e Redirect URLs no Supabase. **Média**
- [ ] Inter Empresas e Sicredi PJ: adiados pelo dono (dependem do suporte dos bancos); o sistema segue sem eles. **Baixa**
- [ ] Resend: verificar `djboss.com.br` no painel da Resend para enviar a qualquer destinatário (com e-mail pessoal verificado, o envio vai só para a sua conta). **Média**
- [ ] Serasa Experian: avaliar e contratar a integração oficial do score (PF/PJ do titular) antes de ativá-la; até lá, o registro do score é manual. **Média**
- [ ] Parecer jurídico antes de importar dados reais do System One. **Baixa até usar**
- [ ] Região das funções da Vercel em São Paulo (`gru1`): não salva no plano Hobby (exige Pro). Só afeta velocidade. **Baixa**
