# Fase 7 — Relatórios e exportações

Status: em andamento. Bloco A pronto para validação (03/12/2026). Blocos B e C a seguir.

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

## Bloco B — a fazer
Painel de dívidas, imóvel à parte, simulador de consórcio da van.

## Bloco C — a fazer
Exportações (CSV/XLSX/PDF) com auditoria e código do autenticador no "exportar tudo", resumo semanal de segunda às 8h, lembrete mensal de revisar permissões.
