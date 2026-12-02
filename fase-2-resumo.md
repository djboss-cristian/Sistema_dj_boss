# Fase 2: Financeiro (resumo)

Status: **concluída, aguardando aprovação do dono** (02/12/2026). Plano: `plano-fase-2.md`.

## O que foi feito

### Telas (Financeiro, com sub-menu)
- **Visão geral**: saldo realizado de cada caixa, custo do mês por categoria (com o % do orçamento), contas atrasadas e vencendo em 7 dias.
- **Novo lançamento**: despesa, receita ou transferência entre caixas.
  - Compra no cartão pede cartão e parcelas. Cada parcela cai na sua fatura.
  - Despesa que se repete: todo mês, todo mês até um mês, parcelada (boleto/financiamento) e uma vez por ano (balão).
  - Valor vazio = "pendente de valor".
  - "Mais detalhes": observações, etiquetas e divisão com integrantes (% ou R$).
- **Lançamentos**: lista por mês de competência, com busca e filtros (caixa, tipo, situação).
  - Detalhe de cada lançamento: informar valor, marcar como pago/recebido, corrigir dados, cancelar com motivo, anexar comprovante.
- **Cartões e faturas**: faturas de cada cartão (em aberto, atrasada, paga), compras de cada fatura e pagamento da fatura.
- **Despesas fixas**: informar/mudar valor ou dia (vale para os meses ainda não pagos) e encerrar (os meses seguintes são cancelados com motivo).
- **Fluxo de caixa** por caixa: 2 meses para trás e 6 para frente, realizado e previsto, saldo no fim de cada mês.
- **Orçamento**: limite mensal por categoria, barra de uso e aviso ao atingir.
- **Contas e cartões**: o cadastro da Fase 1, agora nesta aba.

### Fora do Financeiro
- **Configuração**: os 11 itens do financeiro.md com "a preencher"/"preenchido".
  - Contador, internet, Starlink, operadora, ajuda de aluguel e pró-labore viram despesas fixas no caixa Operacional PJ (boleto, dia 10 até você informar o dia).
  - Ao salvar o valor, os 13 meses lançados recebem o valor.
- **Painel do dia**: a pagar e a receber (atrasados e próximos 7 dias), "N despesas sem valor" e orçamento atingido.

### Regras garantidas
- **Fatura sem duplicidade**: a compra é a despesa (no mês da compra); o pagamento da fatura só tira o dinheiro do caixa. Uma fatura só pode ter um pagamento (também travado no banco).
- **Nada é apagado**: cancelamento sempre com motivo; exclusão bloqueada no banco nas tabelas do financeiro. Tudo passa pela auditoria.
- **Sem internet**: o lançamento fica guardado no aparelho (marcado com o usuário) e é enviado quando a conexão volta. Reenviar não duplica.
  - A tela Novo lançamento fica disponível offline se já foi aberta antes no aparelho.
  - Ao sair da conta, essa tela guardada é apagada.
  - Despesa que se repete precisa de internet.
- **Comprovantes**: armazenamento privado no Supabase (São Paulo).
  - Fotos grandes são reduzidas no celular antes de enviar (até 5 MB).
  - O link para abrir vale 1 minuto e só funciona para quem tem acesso ao financeiro.

### Banco (projeto djboss-dev)
- Migrações 0003 e 0004 aplicadas: 21 tabelas, todas com RLS, 19 gatilhos de auditoria, auditoria imutável.
- Seed fictício do financeiro (`npm run db:seed` agora roda os dois seeds):
  - categorias do financeiro.md;
  - as despesas fixas da Configuração, sem valor;
  - alguns lançamentos de exemplo;
  - uma transferência para a reserva;
  - uma parcela de imóvel de exemplo;
  - limite de Logística.
- Pode rodar o seed de novo: nada é duplicado.

## Testes
- `npm test`: **120 de 120 passando** (13 arquivos), incluindo os obrigatórios:
  - fatura sem duplicidade;
  - pendente de valor fora dos totais;
  - cancelamento sem exclusão física;
  - reenvio offline não duplica;
  - parcelas somam o total exato;
  - compra na fatura certa;
  - transferência não muda o total;
  - orçamento no limite;
  - permissões.
- `npm run typecheck`: sem erros. `npm run build`: concluído.
- **Conferido no navegador**, com dados fictícios:
  - saldos;
  - custo do mês;
  - fluxo de caixa (os números batem com o seed);
  - compra em 2 parcelas (R$ 250,01 + R$ 250,00, em dezembro e janeiro);
  - pagamento de fatura: o caixa caiu exatamente R$ 1.537,41 e o custo do mês não mudou;
  - Configuração do contador atualizando os 13 meses;
  - lançamento sem internet guardado e enviado uma única vez ao reconectar;
  - marcar como pago e cancelar com motivo;
  - comprovante enviado e aberto pelo link temporário.

## Problemas encontrados e corrigidos
- Faltava filtrar as compras de uma fatura (a compra é do mês da compra, a fatura é do mês seguinte). Criei o filtro por fatura, com teste.
- A primeira tentativa de migração no Supabase estourou o tempo (provavelmente uma conexão do servidor de desenvolvimento segurando a tabela). A segunda aplicou normalmente.
- O servidor de desenvolvimento ficou travado depois disso e foi reiniciado. Vale observar se acontece de novo.

## Pendências
1. **Contratante na receita** (decisão sua): o campo existe no banco, mas não aparece na tela. A lista de clientes hoje só é vista por quem tem acesso ao CRM, e cada vendedor vê só a própria carteira. O financeiro pode ver o nome de todos os clientes para marcar quem pagou? Ou isso espera a Fase 5 (contas a receber geradas pelo CRM)?
2. **Balão do imóvel** (pendência 1 do pendencias.md): ainda não foi criado. Quando decidir o valor (R$ 3.750 × R$ 13.500), cadastre em Novo lançamento → "Uma vez por ano (balão)". Também dá para criar agora sem valor, e ele fica como pendente de valor.
3. **Valores da Configuração** (pendências 5 e 6): contador, internet, Starlink, operadora, ajuda de aluguel e pró-labore estão "a preencher". No djboss-dev o contador tem um valor fictício de teste (R$ 450).
4. **Reserva empresarial** (pendência 7) e **regime tributário**: campos prontos na Configuração.
5. **Offline no celular real**: testei a fila simulando a falta de conexão. O service worker só roda na versão publicada; conferir num celular quando o app estiver na Vercel.
6. **Dados de teste no djboss-dev**: uma compra "Microfone (teste)", a fatura de dezembro paga, um lançamento offline cancelado e um comprovante de teste. São fictícios; dá para cancelar ou deixar.
7. Seguem abertas as pendências da Fase 1 (`fase-1-resumo.md`).

## Fica para as próximas fases (como no plano)
- Fase 3: repasse de quarta, comissão, margem e custo por evento.
- Fase 5: contas a receber pelo CRM.
- Fase 6: conciliação e Open Finance.
- Fase 7: comparativos, painel de dívidas, consórcio e previsão.

**Próximo passo:** sua aprovação para começar a Fase 3.
