# Open Finance: conexões bancárias

Documento do módulo feito no comando mestre (fases 3 a 10). Fonte: código em `packages/financeiro/src` e `apps/web/src/app/(app)/financeiro/bancos`.

## O que cada parte faz

| Peça | Arquivo | Função |
|---|---|---|
| Política por titular | `politica-conexoes.ts` | 1 conexão PF + 1 PJ por titular; extras só com liberação; duplicidade recusada |
| Solicitação e aprovação | `solicitacoes-conexao.ts` | Pedido com justificativa; aprovar (quantidade e validade), recusar, revogar; nada por link |
| Painel administrativo | `solicitacoes-conexao.ts` (`resumoOpenFinance`) | Conexões PF/PJ, sem titular, vencidas, com erro, por provedor, pedidos, custo |
| Aviso por e-mail | `montarAvisoDeSolicitacao` | Só aviso + link da área autenticada (precisa da `RESEND_API_KEY` para enviar) |
| Adaptadores de provedor | `bancos/adaptadores.ts` | Um modelo interno (`TransacaoExterna`); Pluggy, Inter PJ, Sicredi PJ, OFX, CSV |
| Retentativa da busca | `sincronizacao.ts` | Só falhas passageiras (5xx, 429, tempo, rede), até 3 tentativas |
| Resumo integrado | `resumo-bancario.ts` | Por conexão e provedor: tratados, pendentes, entradas e saídas |
| Telas | `/financeiro/bancos/conexoes` | Situação do titular, painel do administrador, decisões com 2FA |

## Regras de segurança

- O app nunca guarda senha de banco: o titular autoriza no ambiente do banco (Open Finance) e o app guarda só o identificador da autorização.
- Chaves de provedor ficam só nas variáveis de ambiente do servidor.
- Aprovar, recusar e revogar exigem o código do app autenticador (2FA).
- O administrador não aprova a própria solicitação.
- O e-mail nunca aprova nada: só leva o administrador à área autenticada.
- Revogar ou desligar uma conexão não apaga os movimentos já importados.

## Banco de dados

- `conexao_bancaria`: coluna `titular_id` (migração 0048).
- `solicitacao_conexao`: pedido e decisão completos, com auditoria (migração 0049).
- Todas as tabelas com RLS ligado: a API pública do Supabase não lê nem grava nada; o acesso é pelo servidor do app.

## Pendências

- Widget de conexão da Pluggy dentro do app (hoje o id do item é registrado depois da autorização).
- Webhooks com validação de assinatura e recuperação de eventos perdidos (dependem da API real).
- Prova com as chaves reais da Pluggy.
- Envio de e-mail (chave da Resend).
- Comparar provedores (RPG Connecta, Pluggy, Polp, Openi4Devs) com preços atualizados: depende do dono confirmar custos e limites.
