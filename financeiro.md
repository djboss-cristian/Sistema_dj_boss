\# Financeiro



\## Caixas

\- Três caixas independentes: Operacional PJ, Pessoal PF e Reserva empresarial.

\- Cada caixa tem saldo, extrato e regras próprias.

\- Transferência entre caixas é sempre um lançamento explícito. Nenhum saldo muda sem lançamento.

\- Reserva empresarial: configurável (aplicação dentro do CNPJ ou conta PJ separada). Pendência.



\## Cartões

\- Cartões PJ e PF separados, cada um vinculado ao seu caixa.

\- REGRA CRÍTICA: fatura de cartão nunca é despesa. As compras são lançadas uma a uma. A fatura só registra o pagamento que quita essas compras. O sistema impede duplicidade.



\## Lançamentos

\- Campos: categoria, subcategoria, descrição, valor, competência, vencimento, data de pagamento ou recebimento, caixa, conta ou cartão, forma de pagamento, origem (contratante e evento, para receitas), status (previsto, pago, atrasado, cancelado), anexos, observações e etiquetas.

\- Forma de pagamento obrigatória.

\- Comprovante fotografado pelo celular e anexado ao lançamento.



\## Tipos de despesa

\- Fixa mensal: valor e dia de vencimento, sem data de término.

\- Fixa com prazo: valor, vencimento, início e término.

\- Parcelada: valor total, número de parcelas e data da primeira. Gera as parcelas.

\- Balão anual: valor, mês de vencimento e parcelamento, se houver.

\- Variável por evento: valor real lançado por show (combustível, por exemplo).

\- Eventual: valor, data e pagamento único.

\- Divisão entre integrantes da equipe, por percentual ou valor fixo.



\## Despesa sem valor

\- Item de configuração sem valor vira lançamento com status "pendente de valor".

\- Aparece no painel como alerta ("N itens sem valor"), mas não entra em totais, margens nem projeções.

\- Quando o valor for informado, o lançamento passa a contar em todas as visões, sem recriar nada.



\## Categorias iniciais (editáveis)

\- Equipe: ghost producer (R$ 5.000/mês), filmmaker (R$ 4.000/mês), integrante da equipe (R$ 2.500/mês), marketing (R$ 1.500/mês).

\- Logística: combustível (lançamento real por show).

\- Administrativo: contador, internet, Starlink, operadora e ajuda de aluguel (R$ 500/mês). Contador, internet, Starlink e operadora ainda sem valor: pendente de valor.

\- Comissão do escritório: 20% sobre o valor bruto do show, como despesa variável ligada ao show.

\- Imóvel: parcela de R$ 3.750 por mês, mais balão anual parcelado em 10 vezes. Registrado no CPF e pago pela PJ. Despesa fixa comum, categoria "Imóvel", caixa PJ, sem cadastro nem relatório próprio (decisão do dono, 03/12/2026).

\- Cartão não é categoria de custo.

\- Pró-labore: campo vazio, valor a definir.



\## Repasses

\- Os shows são pagos à agência, que repassa ao artista toda quarta-feira.

\- Registrar o valor esperado por show, a comissão de 20% e o repasse recebido.

\- O sistema sugere a conciliação do crédito no extrato. O responsável financeiro confirma.

\- Alerta para repasse de quarta sem correspondência.



\## Contas a receber

\- Venda fechada no CRM gera parcelas a receber, com vencimento calculado pelas condições do contrato (30, 60, 90 dias, por exemplo).

\- Status: a receber, recebida, atrasada, cancelada.

\- Recebimento vinculado a um caixa. Diferença entre recebido e previsto aparece na conciliação.



\## Visões e alertas

\- Fluxo de caixa realizado e projetado por caixa.

\- Custo operacional mensal, custo por evento e margem por show.

\- Comparação mês a mês, geral e por categoria.

\- Diário, semanal e mensal.

\- Alertas de orçamento por categoria, ao atingir o limite.

\- Alertas de contas a pagar e a receber.

\- Calendário de pagamentos agendados.

\- Painel de dívidas: parcelas, vencimentos e juros pagos.

\- Simulador de consórcio da van, com dados reais de caixa.

\- Previsão de caixa usando o histórico (janeiro costuma ser mais fraco).



\## Conciliação e Open Finance

\- Importação por Open Finance, por agregador autorizado. O consentimento é dado pelo usuário no ambiente oficial do banco.

\- Aviso antes do vencimento do consentimento. Se expirar: aviso claro e importação pausada, sem perda de histórico.

\- Contingência: importação de OFX ou CSV.

\- A conciliação mostra lançamentos sem correspondência no extrato e o inverso.

\- Nunca armazenar senha do banco. Nunca usar raspagem de internet banking.



\## Configuração (tela)

Tela onde o dono preenche valores, sem alterar código. Cada campo tem status: a preencher ou preenchido.

\- Regime tributário: MEI, Simples Nacional, Lucro Presumido ou ainda não definido. Aviso: o teto anual do MEI deve ser verificado com o contador. O sistema não calcula imposto na v1; o imposto é um lançamento com valor informado pelo contador.

\- Contador: valor mensal e dia de vencimento.

\- Internet, Starlink e operadora: valor mensal e dia de vencimento.

\- Ajuda de aluguel: valor mensal (referência R$ 500) e dia de vencimento.

\- Pró-labore: valor a definir.

\- Reserva empresarial: onde fica.

\- Limites do marcador do simulador: 60% e 50%, editáveis.

\- Nome para documentos: "Christian André". Nome de exibição: "DJ Boss".

