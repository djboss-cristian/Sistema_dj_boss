\# Pendências (perguntar ao dono, não decidir sozinho)



1\. ~~Imóvel de R$ 13.500: entra no custo fixo mensal da PJ?~~ **Respondida em 02/12/2026:** entra no custo fixo do rateio.

2\. Número médio de shows por mês. Define o rateio. (Parcial em 02/12/2026: a margem de cada show usa os shows verdes e amarelos do próprio mês. A média ainda vale para o simulador da Fase 5.)

3\. Regime tributário: MEI, Simples Nacional ou Lucro Presumido. Verificar com contador o teto do MEI. (02/12/2026: o sistema não assume regime. A margem usa a "Alíquota de imposto sobre o cachê" da Configuração, em branco até o dono definir com o contador.)

4\. Faturamento real de 2026: os valores informados (R$ 200 mil a R$ 400 mil) não batem com a receita mensal informada (R$ 40 mil a R$ 60 mil). Não usar número algum até a conciliação com notas e extratos.

5\. Valores de contador, internet, Starlink e operadora.

6\. Pró-labore.

7\. Reserva empresarial: aplicação no CNPJ ou conta PJ separada.

8\. Agregador de Open Finance: comparar pelo menos dois antes de contratar.

9\. Identificação do colaborador de R$ 2.500 e do responsável financeiro.

10\. Modelo de contrato (.docx), quando o dono tiver. (03/12/2026: o sistema está pronto para recebê-lo em Configuração › Modelo de contrato. Use os campos {contratante}, {data}, {cidade}, {valor}, {forma\_de\_pagamento} e {parcelas}. Sem o modelo, a venda fecha e nenhum contrato é gerado.)

11\. Parecer jurídico sobre dados da agência (contatos de contratantes e casas) antes de qualquer importação. (02/12/2026: a importação de planilha do CRM está pronta e foi testada só com planilha fictícia. A consulta de CNPJ na BrasilAPI também só foi testada com resposta simulada. Nenhum dado real entra até o parecer.)

12\. Skills instaladas no Code (confirmar na Fase 0).

13\. ~~Arquivo do logo do DJ Boss para o cabeçalho da ficha de produção e do PDF do grupo.~~ **Respondida em 02/12/2026:** logo "BOSS" enviado pelo dono; está na ficha (tela), no PDF do grupo e no .docx.

14\. Textos reais dos três riders (camarim, técnico e efeitos), room list e flight list da equipe fixa. Hoje estão com texto de EXEMPLO na Configuração, marcados "A preencher". O dono preenche em Configuração; as fichas novas passam a sugerir esses valores.

15\. Pluggy (Open Finance para Sicredi, Nubank e Inter PF): contratar e pôr PLUGGY\_CLIENT\_ID e PLUGGY\_CLIENT\_SECRET no .env.local. O código busca contas e movimentos; falta o widget de autorização (Pluggy Connect) na tela: por enquanto o id do item autorizado é colado à mão em Financeiro › Bancos. (03/12/2026)

16\. Inter Empresas: gerar no Internet Banking PJ a integração (client id, secret e certificado .crt/.key) e pôr em INTER\_\* no .env.local. Código pronto para o extrato; não testado com conta real. (03/12/2026)

17\. Sicredi PJ: confirmar com o Sicredi o endereço do token e do extrato (SICREDI\_TOKEN\_URL, SICREDI\_API\_URL, SICREDI\_EXTRATO\_PATH) e o formato da resposta. O cliente está configurável, mas os caminhos são suposição até o banco confirmar. (03/12/2026)

18\. Viacredi: sem API; entra por arquivo OFX (pronto e testado com arquivo de exemplo). Confirmar que o internet banking da Viacredi exporta OFX da conta e da fatura. (03/12/2026)

19\. Notificações push com o app fechado: gerar as chaves (npx web-push generate-vapid-keys), pôr VAPID\_\*, NEXT\_PUBLIC\_VAPID\_PUBLIC\_KEY e CRON\_SECRET no .env.local e agendar uma chamada diária a /api/avisos/enviar (ex.: 8h, cron da hospedagem). Sem isso, os avisos aparecem só quando o app é aberto. No iPhone, o push só funciona com o app instalado na tela inicial. (03/12/2026)

20\. "Esqueci minha senha": incluir o endereço https://<domínio>/entrar/nova-senha (e http://localhost:3000/entrar/nova-senha no desenvolvimento) em Supabase › Authentication › URL Configuration › Redirect URLs. Sem isso, o link do e-mail não volta para o app. (03/12/2026)

21\. Categorias que já existiam foram todas para o caixa PJ. Se alguma for, na verdade, pessoal, criar a equivalente no PF em Financeiro › Categorias (nenhum lançamento PF usava categoria até 03/12/2026). (03/12/2026)

22\. Regras do pós-venda e das parcerias, definidas por padrão até o dono decidir:
   - o pós-venda fica pendente por 60 dias depois do show;
   - o lembrete de parceria começa 15 dias antes da janela de 2 a 3 meses;
   - sem histórico (menos de dois shows), a próxima data sugerida é 90 dias depois.
   (03/12/2026)

23\. Contrato em .docx ou também em PDF? Hoje sai em .docx (editável). (03/12/2026)

24\. Importação do System One, regras padrão até o dono decidir:
   - data de corte 01/11/2026: show já cadastrado antes dessa data não é mexido pela importação;
   - show novo anterior ao corte entra como histórico, na agenda, sem lançar cachê e comissão no financeiro;
   - show com recebimento já pago não tem cachê, data ou status alterados pela importação (aparece como erro na prévia).
   (03/12/2026)

25\. Arquivo real exportado do System One: em 03/12/2026 a planilha "Shows System One.xlsx" (82 linhas) foi lida só para conferir a estrutura, sem gravar nada no banco e sem mostrar nomes, cidades ou contatos. Resultado: 79 linhas entram e 3 dão erro (1 show confirmado sem cachê e 2 linhas vazias). Regras padrão até o dono decidir:
   - "Blocked" (data bloqueada) entra como reserva (amarelo);
   - reserva, data bloqueada ou cancelamento sem cidade entra com a cidade "A definir"; show confirmado continua exigindo cidade;
   - país na coluna UF (ex.: Paraguai, Argentina) vai junto da cidade, e a UF fica vazia;
   - o cachê é a coluna "Valor bruto (R$)"; "Vendas", "Custos", "Valor líquido", "Ajuda de custo", "Data fim", "Line-up" e logística não são importados;
   - "Contratante / contato", "Endereço", "Telefone" e "E-mail" são descartados por serem de contato.
   A importação de verdade desses dados continua dependendo do parecer jurídico (item 11). (03/12/2026)

26\. Proteção contra duas importações do System One ao mesmo tempo: usa trava do Postgres. O banco dos testes (PGlite) executa uma coisa por vez, então essa trava só será provada de verdade no banco real. (03/12/2026)

27\. Pluggy (Open Finance): criar a conta na Pluggy e pôr PLUGGY\_CLIENT\_ID e PLUGGY\_CLIENT\_SECRET no .env.local. Para testar com o banco de mentira da Pluggy, pôr também PLUGGY\_SANDBOX=1. A janela de autorização da Pluggy não foi testada de verdade (sem as chaves, a tela mostra o aviso de chaves faltando). (03/12/2026)

28\. Busca diária dos movimentos: agendar uma chamada diária a /api/bancos/sincronizar com o mesmo CRON\_SECRET dos avisos (ex.: 7h, antes dos avisos das 8h). Sem isso, os movimentos só entram com o botão "Buscar movimentos agora". (03/12/2026)

29\. Regras da conciliação, definidas por padrão até o dono decidir:
   - aviso de autorização do banco vencendo 15 dias antes (dá para mudar em Configurações);
   - a primeira busca traz os últimos 90 dias; as seguintes repetem os últimos 5 dias para não perder movimento atrasado;
   - crédito sugerido para a quarta: de 2 dias antes até 7 dias depois, com valor até 10% diferente do esperado;
   - autorização vencida pausa a busca, mas o histórico já importado fica.
   (03/12/2026)

30\. Extrato em CSV: testado só com arquivo fictício. Com um extrato real de cada banco, conferir se as colunas são reconhecidas e se o formato do valor é lido certo. (03/12/2026)


31\. Relatórios para vendedor e produção: por padrão só Financeiro (e o administrador) têm acesso a Relatórios. Para o vendedor ver o relatório Comercial (só a carteira dele) e o de Shows (só os shows dele, sem valores), o administrador precisa liberar "Relatórios: ver" em Usuários. (03/12/2026)

32\. Regra da previsão de caixa, definida por padrão até o dono decidir:
   - lançado = o que está no sistema e ainda não foi pago (atrasado conta no mês atual) + faturas de cartão em aberto; despesa sem valor não entra;
   - histórico = média do mesmo mês nos anos anteriores (até 3); sem esse mês no histórico, média dos últimos 3 meses fechados que tiveram movimento; no mês atual, desconta o que já entrou ou saiu;
   - provável = o maior entre lançado e histórico, separado para entradas e saídas;
   - faixa = entradas 20% abaixo ou acima; saídas iguais;
   - transferência entre caixas do mesmo escopo não conta; entre PJ e PF conta.
   (03/12/2026)

33\. Relatórios: semana vai de segunda a domingo; "mesmo período do ano passado" no dia e na semana é 52 semanas antes (cai no mesmo dia da semana). O relatório de shows considera o vendedor/escala para quem não é do Financeiro, e "Comercial" conta o vendedor pelo dono da carteira do cliente (não por quem criou a negociação). (03/12/2026)

34\. Minhas vendas e comissões, regras definidas por padrão até o dono decidir:
   - a venda conta no mês e no ano da data do show (não da data em que a venda foi fechada); shows futuros já vendidos aparecem na lista;
   - "3 meses" e "6 meses" contam do primeiro dia do mês (o atual e os 2 ou 5 anteriores) em diante;
   - vendedor sem comissão cadastrada aparece com 0% até o dono definir em Usuários;
   - o vendedor pode ajustar a comissão de qualquer venda da carteira dele, sem aprovação do dono (o ajuste fica registrado na auditoria);
   - meta atingida continua concluída mesmo que um show seja cancelado depois;
   - shows importados como histórico (sem financeiro) ficam fora.
   (03/12/2026)

35\. Vendedor nunca acessa o Financeiro: travado no servidor (permissão recusada mesmo se o dono tentar liberar) e no banco (gatilho que recusa Financeiro para vendedor e recusa virar vendedor quem tem Financeiro). Na Fase 8, a IA precisa usar as mesmas funções com checagem de permissão. Se um dia o dono quiser um vendedor com acesso ao Financeiro, a pessoa precisa mudar de papel. (03/12/2026)

36\. Painel de dívidas, regras por padrão até o dono decidir:
   - dívida = despesa recorrente parcelada, fixa com prazo ou balão anual; fixa mensal comum não entra;
   - fixa mensal e balão anual sem término cadastrado aparecem como "sem prazo" (não dá para saber quanto falta);
   - juros = total das parcelas menos o valor financiado (só com o valor financiado informado).
   (03/12/2026)

37\. Simulador de consórcio, regras por padrão até o dono decidir:
   - seguro = percentual ao mês sobre a carta (algumas administradoras cobram sobre o saldo devedor);
   - lance pago à vista, reduzindo o valor das parcelas (não o prazo); lance embutido não é simulado;
   - reajuste anual aplicado à parcela a cada 12 meses;
   - financiamento pela tabela Price, com o lance como entrada; "juntar na Reserva" junta o valor da carta de hoje, sem reajuste do preço da van;
   - sobra do caixa = recebido menos pago no PJ (compra no cartão na data da compra) nos últimos 6 meses fechados.
   (03/12/2026)

38\. Imóvel, parcelas atrasadas, correção do balão e ajustes, regras por padrão até o dono decidir:
   - o imóvel é despesa fixa comum (categoria "Imóvel", caixa PJ), sem cadastro nem relatório próprio; o balão aparece no painel de dívidas como qualquer outro;
   - os valores reais do imóvel (parcela, balão e parcelas atrasadas) ainda não estão no sistema: as atrasadas entram sem valor, com a observação "valor a levantar", e o dono informa cada uma depois;
   - correção do balão "em valor" soma esse valor ao total do ano (não substitui o total);
   - "próximo ciclo" = o primeiro ciclo do balão que ainda não começou e não tem parcela paga; o ciclo atual nunca é corrigido;
   - um ajuste de cada tipo por parcela (juros, multa, desconto, correção); lançar de novo atualiza o valor. Ajuste só em parcela paga (ou junto, com "Pagar com juros"); desconto entra negativo;
   - mudar o valor da despesa fixa (em Despesas fixas) continua atualizando os meses não pagos de hoje em diante, inclusive um mês que tenha sido editado à mão. Para manter um mês diferente, edite-o de novo depois.
   (03/12/2026)

39\. Exportações e resumo semanal, regras por padrão até o dono decidir:
   - o período da exportação do contador segue a competência (mês) dos lançamentos; a coluna "Data" mostra o pagamento (ou o vencimento, se não pago; a compra, no cartão);
   - a base do CRM exportada leva nome, cidade, carteira, etiquetas e se o cadastro está incompleto, sem os contatos (telefone, e-mail). Incluir contatos? Pede decisão (dado pessoal);
   - para o administrador, "Minha carteira" é a base inteira e também pede o código;
   - o resultado da semana passada no resumo só aparece para quem tem Financeiro e Relatórios; quem tem só Financeiro vê as contas e a quarta;
   - "8h" depende do horário em que a rotina diária é agendada no servidor (já existente); o resumo sai na primeira rodada da segunda.
   (03/12/2026)