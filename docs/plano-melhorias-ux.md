# Plano de melhorias e evolução — DJ Boss Sistema

Data: 2026-12-08  
Base: análise geral do app (código + docs + jornadas por papel).  
Regra: seguir `fases.md`/`CLAUDE.md` (pt-BR, centavos, sem segredos, testes, sem decidir pendências do dono).

## Objetivo
Tornar o DJ Boss confiável e óbvio no uso real: cada centavo rastreável, rotina diária/fechamento simples, navegação clara por papel, e menos trabalho manual.

## Princípios (não negociar)
- Fatura nunca é despesa; um fato financeiro = um lançamento (vínculos, não duplicata).
- Nada some sem rastro: auditoria legível + desfazer.
- Permissões no servidor; vendedor nunca vê Financeiro; dados sensíveis mínimos.
- Sem dados reais em dev; sem segredos no código.
- Mudanças em blocos pequenos, com testes e validação.

## Mapa de prioridade

### P0 — Confiabilidade para uso real (começar agora)
1. **Rastreabilidade do lançamento (UI)**
   - Bloco “Origem e vínculos” no detalhe do lançamento: origem (manual/cupom/extrato/Open Finance/System One/CRM/recorrência/ajuste/adiantamento), vínculos (conta/cartão, fatura, movimento bancário, cupom, evento/cliente/negociação, parcela, repasse, rateio, pessoa reembolso, comprovante) com links.
   - “Histórico” legível (auditoria): criado/confirmado/conciliado/pago/ajustado/cancelado/desfeito.
   - Aceite: qualquer lançamento responde “de onde veio?” sem abrir o banco.
2. **Conciliação e fechamento**
   - Visão de fechamento por conta/mês: saldo inicial + entradas − saídas = saldo final (sistema) vs extrato; diferença explícita.
   - Estados claros: novo / sugerido / conciliado / ignorado / dúvida / duplicado.
   - Fila de pendências: sem valor, sem categoria, não conciliado, cupom para confirmar.
   - Split de transação (1 movimento paga N itens) e desfazer conciliação sempre visível.
3. **Onboarding / “a configurar” (Painel)**
   - Cartão no Painel (admin): checklist de setup real (data início PJ/PF, saldos abertura, contas/cartões, categorias, comissão/imposto, perfis/pessoas, modelo contrato, banco/chaves, cron/avisos) com link direto e status.
   - Respeita itens já preenchidos em Configuração.
4. **Navegação e clareza**
   - Agrupar subnav do Financeiro por intenção (Lançar / Acompanhar / Rotina / Analisar / Configurar), “avançado” recolhido; manter busca rápida.
   - Renomear “Usuários”→“Acessos e permissões” (rótulo) e deixar regra clara Pessoas x Acessos x Configuração.
   - Busca global (show/cliente/lançamento/pessoa) + atalhos.
5. **Defesas anti-erro financeiro**
   - Avisos/validações: pagamento de fatura não é despesa (reforço UI), cartão PJ x PF, duplicado provável (valor+data+descrição), estorno como inverso vinculado, transferência detectada.
   - Confirmação antes de ações em massa; desfazer padronizado.

### P1 — Operação diária por papel
6. **CRM operacional**
   - Próxima atividade (data+texto) obrigatória no fluxo, visão “meu dia / atrasadas”.
   - Timeline unificada do cliente (lead, contatos, propostas, contrato, shows, pós-venda, mensagens).
   - Modelos de mensagem WhatsApp (1 toque, sem massa) com variáveis e log na timeline.
   - Distribuição de leads configurável (padrão dono) + fila “sem dono”.
   - Detecção de duplicado e merge com auditoria.
7. **Produção / equipe**
   - “Minhas tarefas” agregadas (pendências por show escalado).
   - Modelos de checklist por tipo de evento.
   - Biblioteca logística (veículos, hotéis, motoristas, fornecedores) reutilizável.
   - Portal simples artista/equipe: meus shows, roteiros, pagamentos/reembolsos/diárias (leitura).
8. **Financeiro do dia a dia**
   - Modo rápido mobile (lançar em 3 toques), ações fixas.
   - Saldo por conta/cartão e fatura “show vs geral” visível.
   - Regras de conciliação configuráveis (janela/tolerância) + log do automático.

### P2 — Escala / profissionalização
9. Cobrança Pix/boleto por parcela + baixa automática por ID (conciliação forte).
10. Assinatura eletrônica de contrato + gestão de modelos/versionamento.
11. Cálculo de rota/tempo real no simulador (cache; distância manual como fallback).
12. Pacote contábil (competência + anexos + DRE + extrato) e layouts CSV salvos.
13. NFS-e plugável (após recibo; depende de provedor/município).

### P3 — Expansões (somente após P0–P1 sólidos)
14. WhatsApp API oficial transacional (templates), calendário bidirecional opcional, integrações contábeis específicas.

## Dependências / decisões do dono (não bloquear código)
- Chaves/contas: Pluggy/Inter/Sicredi, Resend, ANTHROPIC_API_KEY, VAPID/CRON, Supabase prod/Vercel/domínio.
- Regras de negócio pendentes: `pendencias.md` (regime/imposto, valores fixos, modelo contrato real, parecer jurídico dados, distribuição lead, base comissão).
- NFS-e/assinatura/cobrança: escolha de provedor.

## Plano de execução (ordem real)
- [x] P0.1a Rastreabilidade: bloco “Origem e vínculos” no lançamento (dados existentes).
- [x] P0.1b Rastreabilidade: histórico/auditoria legível no lançamento.
- [ ] P0.3 Cartão “A configurar” no Painel (admin) com checklist real.
- [ ] P0.4 Agrupar navegação do Financeiro por intenção.
- [ ] P0.2 Fechamento/conciliação por conta+mês e fila de pendências.
- [ ] P0.5 Defesas anti-erro (duplicado provável/transferência detectada/estorno).
- [ ] P1.6 Busca global + próximos passos CRM.
- [ ] P1.7/P2 conforme validação.

## Começando agora (nesta execução)
1. Rastreabilidade do lançamento: montar vínculos/origem e linha do tempo a partir de dados + auditoria, exibir no detalhe.
2. Cartão “A configurar” no Painel.
3. Agrupar navegação do Financeiro.
4. Testes + typecheck + resumo.

## Critérios de pronto por entrega
- Testes do pacote afetado passando + `npm run typecheck`.
- Sem float em dinheiro; sem segredo; sem dados reais.
- Resumo do que mudou + pendências para o dono.
