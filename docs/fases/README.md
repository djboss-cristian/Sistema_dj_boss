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
- Base: 85 telas, 23 rotas de API, 121 arquivos de teste, 1250 testes passando e typecheck limpo (17/12/2026).
- É uma estimativa por evidência, não uma contagem exata: fases sem critério de pronto mensurável pesam menos.

## Pendências manuais (dependem do dono)

- [ ] Rodar a migração de produção no terminal, para aplicar as migrações 0046 e 0047: no PowerShell, `$env:DATABASE_HOST_IP="52.67.1.88"` e depois `npm run db:migrate:producao`. A rede do dono não tem rota IPv6 (NAT64), e o Node tenta IPv6 até dar timeout; o script `packages/db/src/migrar.ts` aceita `DATABASE_HOST_IP` para trocar o host por um IPv4 do pooler (17/12/2026). **Alta**
- [ ] Configurar o domínio `sistema.djboss.com.br` (CNAME no DNS do `djboss.com.br`) e adicionar o domínio na Vercel. **Média**
- [ ] Atualizar as URL de login no Supabase (Site URL e Redirect URLs) com o domínio final, para "esqueci minha senha" funcionar. **Média**
- [ ] Cadastrar `CRON_SECRET` e as chaves VAPID na Vercel (as rotinas diárias e os avisos push só funcionam com elas). **Média**
- [ ] Chaves reais das integrações: Pluggy, Inter Empresas, Sicredi PJ, Turnstile, Anthropic, Resend. **Média**
- [ ] Serasa Experian: avaliar e contratar a integração oficial do score (PF/PJ do titular) antes de ativá-la; até lá, o registro do score é manual. **Média**
- [ ] Parecer jurídico antes de importar dados reais do System One. **Baixa até usar**
- [ ] Ajustar a região das funções da Vercel para São Paulo (`gru1`). **Baixa**
