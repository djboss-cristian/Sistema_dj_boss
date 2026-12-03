# Fase 7 — Relatórios e exportações

Status: em andamento. Blocos A e B prontos para validação (03/12/2026). Bloco C a seguir.

## Bloco A — Relatórios (pronto)

Novo pacote `packages/relatorios` e a área **Relatórios** com cinco abas (cada pessoa vê só as que pode abrir):

- **Resumo do período**: dia, semana (segunda a domingo) ou mês, com setas para andar no tempo. Entradas, saídas e resultado, com comparação contra o período anterior e o mesmo período do ano passado (seta + palavra "subiu/caiu", nunca só cor). Tabela por categoria nos três períodos. Despesas sem valor ficam fora e são avisadas. PJ e PF separados.
- **Mês a mês**: 12 meses lado a lado, gráfico de entradas e saídas (com dica ao passar o mouse ou tocar) e tabela por categoria.
- **Previsão de caixa**: 6 meses, saldo provável com faixa de 20% nas entradas, aviso quando o caixa fica negativo. Respeita o "Mostrar saldos" (gráfico e saldos ficam ocultos até pedir).
- **Shows**: só os verdes contam como confirmados; reservas e cancelados à parte. Cachê, comissão, custos, resultado e margem iguais aos da página de cada show. Por cidade, por contratante e (no ano) por mês. Sem Financeiro: só os próprios shows e sem valores.
- **Comercial**: por vendedor (dono da carteira) — novas, propostas, fechadas com valor, perdidas, taxa de fechamento e o que está em aberto agora por etapa. Quem não é administrador vê só a própria carteira.

Critérios dos números financeiros (os mesmos do DRE): compra no cartão conta na data da compra; pagamento de fatura e transferência não entram; pago na data do pagamento, o resto no vencimento.

Cores dos gráficos: azul (entradas) e terracota (saídas), conferidas no validador de daltonismo e contraste nos temas claro e escuro.

### Testes
- 28 testes novos no pacote de relatórios (períodos, financeiro, mês a mês, shows, comercial, previsão, permissões).
- Suíte completa: 459 testes passando. Checagem de tipos e build sem erro.
- Conferido no navegador com dados de exemplo: as cinco abas, a dica do gráfico, o "Mostrar saldos" na previsão e a tela de celular (sem rolagem lateral).

### Pendências novas
Itens 31 a 33 do `pendencias.md` (liberação de Relatórios para vendedor, regra da previsão, regras de período e de vendedor).

## Extra (pedido do dono) — Minhas vendas e comissões
Painel do vendedor no CRM (comissão percentual ou fixa, ajuste por venda, totais do mês e do ano), metas do vendedor com comemoração, status das parcelas só se o dono ligar, e vendedor bloqueado no Financeiro no servidor e no banco. Itens 34 e 35 do `pendencias.md`.

## Bloco B — Dívidas e consórcio (pronto)
Duas abas novas em Relatórios (só com Financeiro e Relatórios):

- **Dívidas**: tudo que é parcelado, fixo com prazo ou balão anual (o imóvel entra como qualquer outra despesa). Para cada uma: parcelas pagas e restantes, barra de progresso, próximos vencimentos (atrasados marcados), falta pagar, pago no ano, total do contrato e juros. O valor financiado é informado ali mesmo (quem edita o Financeiro). Quitadas ficam à parte.
- **Consórcio**: carta, prazo, administração, fundo de reserva, seguro, reajuste e lance. Mostra a parcela (e a do último ano), o custo total, quanto ocupa da sobra real do PJ (cabe / atenção / não cabe, com a sobra mês a mês) e compara com financiamento e com juntar na Reserva. Simulações salvas com nome. Só cálculo: nada é lançado.

### Testes
- 13 testes novos (dívidas, consórcio conferido à mão, sobra do PJ, permissões).
- Suíte completa: 483 testes passando. Checagem de tipos sem erro.
- Conferido no navegador com dados de exemplo, inclusive no celular (sem rolagem lateral).

### Pendências novas
Itens 36 e 37 do `pendencias.md`.

## Ajuste (pedido do dono) — Imóvel, despesas fixas e "Ajustes e juros"
- O imóvel deixou de ter relatório próprio: é despesa fixa comum (categoria "Imóvel", caixa PJ). Nenhum dado foi apagado.
- Despesas fixas: "Lançar parcelas atrasadas" (vencidas, sem valor, "a levantar") e, no balão, "Correção anual" (percentual ou valor) com "Aplicar no próximo ciclo", que corrige só as parcelas não pagas do próximo ciclo.
- Cada parcela é independente: editar uma não muda as outras.
- Nova aba Financeiro › Ajustes e juros (data, parcela de origem, tipo, valor, totais por tipo). Botão "Pagar com juros" nas parcelas atrasadas: paga pelo valor base e lança juros, multa ou desconto à parte (aparecem separados no DRE e no orçamento).
- 9 testes novos (ocorrência independente, atrasadas sem duplicar, correção sem duplicar, ajustes sem duplicar, permissões). Item 38 do `pendencias.md`.

## Bloco C — a fazer
Exportações (CSV/XLSX/PDF) com auditoria e código do autenticador no "exportar tudo", resumo semanal de segunda às 8h, lembrete mensal de revisar permissões.
