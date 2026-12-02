# Fase 2: Financeiro (plano)

Aprovada pelo dono em 02/12/2026. Base: financeiro.md, fases.md e plano-fase-0.md.

## Entregas
1. **Lançamentos**: receita, despesa, transferência entre caixas e pagamento de fatura. Campos do financeiro.md: categoria, subcategoria, descrição, valor, competência, vencimento, data de pagamento, caixa, conta ou cartão, forma de pagamento (obrigatória), contratante (receita), status, comprovante, observações e etiquetas.
2. **Status**: previsto, pago e cancelado são gravados. "Atrasado" (previsto com vencimento passado) e "pendente de valor" (sem valor) são calculados, para nunca ficarem desatualizados.
3. **Tipos de despesa** (despesas recorrentes): fixa mensal, fixa com prazo, parcelada, balão anual (com parcelamento), por evento e eventual. O modelo gera os lançamentos; não gera duas vezes o mesmo mês.
4. **Divisão entre integrantes**: por percentual ou valor fixo, sem passar do total.
5. **Pendente de valor**: fora de totais, saldos, projeções e orçamento; alerta "N itens sem valor" no painel; ao informar o valor, o mesmo lançamento passa a contar.
6. **Cartão e fatura**: compras lançadas uma a uma (também parceladas), cada compra cai em uma única fatura pelo dia de fechamento. O pagamento da fatura sai do caixa, nunca conta como despesa e só pode existir um pagamento ativo por fatura.
7. **Fluxo de caixa** por caixa: saldo, entradas e saídas realizadas e projetadas mês a mês.
8. **Custo mensal**: despesas por categoria no mês (por competência).
9. **Orçamento**: limite mensal por categoria, alerta ao atingir.
10. **Configuração**: os itens do financeiro.md com status "a preencher" ou "preenchido". Contador, internet, Starlink, operadora, ajuda de aluguel e pró-labore viram despesas fixas; ao preencher o valor, os lançamentos pendentes recebem o valor.
11. **Comprovante**: foto do celular anexada ao lançamento, em armazenamento privado no Supabase (São Paulo).
12. **Lançamento offline**: o celular guarda o lançamento sem conexão e envia quando volta; reenviar não duplica.
13. **Painel do dia**: contas atrasadas, a vencer em 7 dias, itens sem valor e orçamento estourado.
14. Cancelamento sempre com motivo, sem exclusão física (bloqueado também no banco). Tudo auditado.

## Testes obrigatórios (TDD)
Fatura sem duplicidade; pendente de valor fora dos totais; cancelamento sem exclusão física; reenvio offline não duplica. Mais: parcelas somam o total exato em centavos, compra cai na fatura certa, transferência não muda o total da empresa, orçamento alerta no limite, permissões (ver não edita, sem permissão não vê).

## Fica para outras fases (como no plano da Fase 0)
Repasse de quarta, comissão, margem e custo por evento (Fase 3); contas a receber geradas pelo CRM (Fase 5); conciliação e Open Finance (Fase 6); comparação mês a mês, diário e semanal, painel de dívidas, consórcio e previsão por histórico (Fase 7).

## Decisões tomadas por mim (dá para mudar)
- Compra feita no dia do fechamento ou depois vai para a fatura seguinte.
- Parcelas em centavos: a diferença de arredondamento fica nas primeiras parcelas.
- Integrantes da divisão são nomes livres por enquanto; na Fase 3 passam a ser a equipe cadastrada.
- O seed de desenvolvimento usa os nomes de categorias do financeiro.md, mas com valores fictícios. Os valores reais você preenche no sistema.

## Pendências do dono que afetam esta fase (não bloqueiam)
- Valor do balão do imóvel e o conflito R$ 3.750 × R$ 13.500 (pendências 1): o balão entra como "pendente de valor".
- Valores de contador, internet, Starlink, operadora e pró-labore (pendências 5 e 6): entram como "pendente de valor".
- Onde fica a reserva empresarial (pendência 7): campo na Configuração.
