# Ajustes do Financeiro (pedido do dono, 03/12/2026)

Tudo com dados de exemplo. Nenhum dado existente foi apagado; a migração 0013 só acrescenta tabelas e colunas.

## O que mudou

**Estrutura**
- PJ e PF são caixas separados. No Financeiro, o seletor "Empresa (PJ) / Pessoal (PF)" no topo escolhe o caixa; todas as abas mostram só ele, com categorias, orçamento, metas e bancos próprios. Só o Painel do dia mostra os dois, lado a lado, sem somar.
- Transferência entre PJ e PF (ex.: pró-labore) continua possível e aparece nos dois caixas, porque mexe nos dois.
- Saldos ficam ocultos ("R$ ••••") até tocar em "Mostrar saldos". Ao recarregar o app, voltam a ficar ocultos. Receitas e despesas continuam visíveis.
- "Repasse" virou "Recebimento" em todas as telas (o endereço antigo /financeiro/repasses leva para /financeiro/recebimentos).
- Nova aba Categorias: criar, renomear, reordenar, remover e restaurar categorias de despesa e de receita.
- Orçamento: adicionar categoria com limite, renomear, remover e reordenar direto na tela.
- Ordem das abas configurável (botão ⇅ no fim das abas), com "Voltar à ordem padrão".

**Lançamento e filtros**
- Botão "+ Novo lançamento" fixo no topo de todas as telas do Financeiro (o formulário já começa com Despesa / Receita / Transferência).
- Filtro de período em Visão geral, Lançamentos, Fluxo de caixa, Orçamento e DRE: mês anterior / próximo, Este mês, Últimos 3 meses, Últimos 6 meses, Histórico completo e um campo que entende "mar 2026", "03/2026", "2026", "jan a mar 2026".

**Login**
- Mostrar senha, Salvar senha neste aparelho (o app não guarda a senha: quem guarda é o gerenciador de senhas do navegador) e Esqueci minha senha (e-mail do Supabase com link para /entrar/nova-senha, que pede também o código do app autenticador).

**Inteligência**
- DRE por período: receitas, custos dos shows (PJ), resultado bruto, despesas, resultado e margem, com quebra mês a mês.
- Saúde do caixa: diagnóstico e recomendações por regra (saldo e projeção negativos, contas atrasadas, fôlego em meses, gasto maior que a receita, orçamento estourado, recebimentos atrasados, despesas sem valor, reserva abaixo de 3 meses).
- Avisos de vencimento: notificação no navegador ao abrir o app (contas que vencem hoje e amanhã e resumo das atrasadas, PJ e PF) e push com o app fechado (depende das chaves VAPID e da rotina agendada; ver pendência 19).

**Bancos e cartões**
- Aba Bancos: importação de OFX (conta e fatura), conexões automáticas (Pluggy, Inter Empresas, Sicredi PJ) com as chaves só em variáveis de ambiente, e uma área de conferência. Nada vira lançamento sem confirmação.
- Compras no cartão são agrupadas por cartão (identificado pelos 4 últimos dígitos) e, ao lançar, entram na fatura certa pelo fechamento cadastrado. O pagamento da fatura na conta é separado automaticamente e nunca vira despesa. O mesmo movimento nunca entra duas vezes.
- Cartões e faturas: cada fatura mostra as compras que a compõem.

**Metas**
- Centro de Metas por caixa: nome, valor-alvo, ícone trocável, barra de progresso (valor informado ou saldo do caixa) e comemoração com confete quando chega a 100%.
- Quadro de metas concluídas ("Motivo de orgulho"), oculto por padrão; aparece no Painel do dia só se ativar "Mostrar no painel principal".

## Testes
- 359 testes passando (21 novos para período, categorias, DRE, saúde, metas, preferências, avisos, OFX, importação e conversão Pluggy/Inter), typecheck e build sem erros.
- Conferido no app rodando: login (mostrar senha, esqueci minha senha), Painel do dia com PJ e PF, todas as abas do Financeiro em PJ e em PF, período digitado, saldos ocultos e revelados.
- Não testado com bancos reais nem com push real (faltam chaves; ver pendências 15 a 20).
