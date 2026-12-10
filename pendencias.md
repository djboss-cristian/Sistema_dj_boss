\# Pendências (perguntar ao dono, não decidir sozinho)



1\. ~~Imóvel de R$ 13.500: entra no custo fixo mensal da PJ?~~ **Respondida em 02/12/2026:** entra no custo fixo do rateio.

2\. ~~Número médio de shows por mês.~~ **Resolvida em 10/12/2026:** não existe média fixa (varia de 3 a 15). O sistema **informa** quantos shows tem por mês (dashboard/relatório), em vez de assumir média.

3\. ~~Regime tributário: MEI, Simples Nacional ou Lucro Presumido.~~ **Resolvida em 10/12/2026:** cadastrado por artista individualmente (MEI, Simples, Presumido, Real).

4\. ~~Faturamento real de 2026.~~ **Desconsiderada em 10/12/2026:** não existe faturamento anotado; começa a valer a partir do uso real.

5\. ~~Valores de contador, internet, Starlink e operadora.~~ **Removida em 10/12/2026:** despesas comuns, não pendências.

6\. Pró-labore.

7\. ~~Reserva empresarial: aplicação no CNPJ ou conta PJ separada.~~ **Resolvida em 10/12/2026:** é uma função (não pendência). O usuário escolhe onde criar (conta PJ, Inter, etc.); cada artista pode ter reserva própria.

8\. Agregador de Open Finance: comparar pelo menos dois antes de contratar.

9\. ~~Identificação do colaborador de R$ 2.500 e do responsável financeiro.~~ **Removida em 10/12/2026:** despesa normal, cadastrar do zero.

10\. ~~Modelo de contrato (.docx).~~ **Resolvida em 10/12/2026:** não é pendência bloqueante. O sistema funciona sem modelo (venda fecha, nenhum contrato é gerado). Quando houver modelo, entra em Configuração; também deve sair em PDF (item 23).

11\. Parecer jurídico sobre dados da agência (contatos de contratantes e casas) antes de qualquer importação. (02/12/2026: a importação de planilha do CRM está pronta e foi testada só com planilha fictícia. A consulta de CNPJ na BrasilAPI também só foi testada com resposta simulada. Nenhum dado real entra até o parecer.)

12\. ~~Skills instaladas no Code.~~ **Removida em 10/12/2026:** confirmar na Fase 0, não é pendência.

13\. ~~Arquivo do logo do DJ Boss para o cabeçalho da ficha de produção e do PDF do grupo.~~ **Respondida em 02/12/2026:** logo "BOSS" enviado pelo dono; está na ficha (tela), no PDF do grupo e no .docx.

14. ~~Textos reais dos três riders (camarim, técnico e efeitos), room list e flight list da equipe fixa.~~ **Resolvida em 10/12/2026:** fácil resolver depois em Configuração, não é pendência.

15\. Pluggy (Open Finance para Sicredi, Nubank e Inter PF): contratar e pôr PLUGGY\_CLIENT\_ID e PLUGGY\_CLIENT\_SECRET no .env.local. O código busca contas e movimentos; falta o widget de autorização (Pluggy Connect) na tela: por enquanto o id do item autorizado é colado à mão em Financeiro › Bancos. (03/12/2026)

16\. Inter Empresas: gerar no Internet Banking PJ a integração (client id, secret e certificado .crt/.key) e pôr em INTER\_\* no .env.local. Código pronto para o extrato; não testado com conta real. (03/12/2026)

17\. Sicredi PJ: confirmar com o Sicredi o endereço do token e do extrato (SICREDI\_TOKEN\_URL, SICREDI\_API\_URL, SICREDI\_EXTRATO\_PATH) e o formato da resposta. O cliente está configurável, mas os caminhos são suposição até o banco confirmar. (03/12/2026)

18\. Viacredi: sem API; entra por arquivo OFX (pronto e testado com arquivo de exemplo). Confirmar que o internet banking da Viacredi exporta OFX da conta e da fatura. (03/12/2026)

19\. Notificações push com o app fechado: gerar as chaves (npx web-push generate-vapid-keys), pôr VAPID\_\*, NEXT\_PUBLIC\_VAPID\_PUBLIC\_KEY e CRON\_SECRET no .env.local e agendar uma chamada diária a /api/avisos/enviar (ex.: 8h, cron da hospedagem). Sem isso, os avisos aparecem só quando o app é aberto. No iPhone, o push só funciona com o app instalado na tela inicial. (03/12/2026)

20\. "Esqueci minha senha": incluir o endereço https://<domínio>/entrar/nova-senha (e http://localhost:3000/entrar/nova-senha no desenvolvimento) em Supabase › Authentication › URL Configuration › Redirect URLs. Sem isso, o link do e-mail não volta para o app. (03/12/2026)

21\. ~~Categorias que já existiam foram todas para o caixa PJ.~~ **Resolvida em 10/12/2026:** o sistema deve sugerir/classificar categorias por escopo (PJ/PF/ambos) com inteligência; revisar na Fase 6 do plano.

22\. ~~Regras do pós-venda e das parcerias.~~ **Resolvida em 10/12/2026:** são sugestões (não regra rígida). Padrão mantido: pós-venda 60 dias; lembrete parceria 15 dias antes da janela 2-3 meses; sem histórico, sugere 90 dias.

23\. ~~Contrato em .docx ou também em PDF?~~ **Resolvida em 10/12/2026:** deve sair também em PDF.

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

35\. **Atualizada em 10/12/2026 (pivot multi-artista):** vendedor continua bloqueado do Financeiro PJ da agência, MAS ganha acesso ao escopo `pessoal_pf` (caixa PF, lançamentos PF, categorias PF) para controlar vendas/gastos/lucro pessoal. Permissões por escopo, não por módulo inteiro. Ver item 45 e Fase 4 do plano.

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

38\. ~~Imóvel, parcelas atrasadas, correção do balão e ajustes.~~ **Resolvida em 10/12/2026:** imóvel é despesa comum (categoria "Imóvel", caixa PJ), sem tratamento especial. Detalhes ficam para quando o sistema estiver em uso.

39\. Exportações e resumo semanal, regras por padrão até o dono decidir:
   - o período da exportação do contador segue a competência (mês) dos lançamentos; a coluna "Data" mostra o pagamento (ou o vencimento, se não pago; a compra, no cartão);
   - a base do CRM exportada leva nome, cidade, carteira, etiquetas e se o cadastro está incompleto, sem os contatos (telefone, e-mail). Incluir contatos? Pede decisão (dado pessoal);
   - para o administrador, "Minha carteira" é a base inteira e também pede o código;
   - o resultado da semana passada no resumo só aparece para quem tem Financeiro e Relatórios; quem tem só Financeiro vê as contas e a quarta;
   - "8h" depende do horário em que a rotina diária é agendada no servidor (já existente); o resumo sai na primeira rodada da segunda.
   (03/12/2026)
40\. Fechamento do Bloco A ("Pronto para uso real"). O que depende do dono:
   - **Antes de usar de verdade:**
     - perfis reais de quem vai usar;
     - dados das pessoas (equipe, contatos);
     - data de início do uso;
     - saldos de abertura de cada conta e cartão.
   - **Na publicação:**
     - agendar `/api/lixeira/limpar` e os avisos diários na Vercel.
   - **Regras por padrão até o dono decidir:**
     - importação do System One: a coluna "Cachê" é tratada como o valor total. Se a planilha tiver uma coluna de ajuda de custo, a ajuda é descontada desse total. Confirmar se é assim mesmo;
     - quem pode exportar o "Explorar gastos": hoje basta ver o Financeiro. Deveria exigir também o relatório financeiro?
     - comissão do vendedor: por padrão é calculada sobre o cachê artístico e pode mudar para o valor total em cada venda (vendida por terceiros). Também ainda não decidido se o relatório de comissões mostra shows sem financeiro;
     - rateio: falta uma tela para editar um rateio já salvo e para renomear ou arquivar centros de custo.
   - **LGPD:**
     - a auditoria guarda os dados de uma pessoa mesmo depois que ela é apagada de vez;
     - chaves Pix escritas em "observações" ficam em texto livre;
     - uma ficha de produção pode citar uma pessoa que já foi apagada (o nome fica, sem o vínculo).
   (07/12/2026)

41\. Revisão final do Bloco A, decisões tomadas por padrão até o dono confirmar:
   - mudar a base da comissão do vendedor (cachê artístico ou valor total) é só do administrador; o vendedor vê a base, mas não muda. Se o vendedor também puder mudar, é só liberar;
   - a chave Pix da pessoa não é mais copiada nas observações do lançamento; quem paga abre o cadastro da pessoa;
   - o banco de desenvolvimento tem shows que parecem reais (importados do System One: nomes de eventos, cidades e locais). A regra é usar só dados de exemplo no desenvolvimento: confirmar se são reais e, se forem, apagar e reimportar com dados fictícios.
   (07/12/2026)

42\. Publicação (colocar o sistema online), adiada para o fim a pedido do dono (07/12/2026). O passo a passo completo está em `publicacao.md`. O que depende do dono:
   - criar a organização "DJ Boss Produção" no Supabase, no plano Pro (pagamento), e o projeto `djboss-producao` na região de São Paulo;
   - criar o arquivo `apps/web/.env.producao.local` com o endereço do banco (porta 6543), nome e e-mail do dono;
   - escolher entre um repositório privado no GitHub ou a publicação pela linha de comando da Vercel;
   - domínio do sistema.
   Depois disso, o Claude roda a criação das tabelas e guia as configurações de acesso, a Vercel e os avisos agendados.

43\. Bloco B (automação: cupom com IA, reembolso, adiantamento, conciliação e relatórios), decisões tomadas por padrão até o dono confirmar (08/12/2026):
   - **Reembolso:** "Pago por <pessoa>" deixa a despesa como prevista (a pagar). Ela entra no DRE no mês da compra, mas só sai do caixa quando o reembolso é pago. Não há lançamento extra.
   - **Adiantamento de viagem:** o dinheiro entregue não é despesa. Os gastos feitos com ele são despesas pagas em dinheiro. O acerto registra a sobra devolvida ou o que faltou. Os movimentos do banco da entrega e do acerto são ligados ao adiantamento sozinhos (mesmo valor, até 3 dias, só um candidato) e, por enquanto, essa ligação não tem "desfazer".
   - **Junção automática com o banco:** mesmo valor exato, até 3 dias de diferença, mesma conta ou cartão e um único candidato. Vira "dúvida" quando há dois ou mais candidatos, ou valor até 5% diferente. O Pix de cachê quita a receita prevista de mesmo valor que vence em até 10 dias, se houver só uma.
   - **Cupom com itens de várias categorias:** vira um lançamento por categoria, com a foto no primeiro. Ao juntar com um lançamento que já existe, ele é dividido nas mesmas categorias, mantendo o total.
   - **Show sugerido no cupom:** o show não cancelado até 2 dias antes ou depois da data do cupom. Se houver mais de um, ou nenhum, não sugere.
   - **DRE para investidor:** deduções são a comissão da agência e as categorias com "Imposto" no nome. O resultado financeiro são os juros e multas e as categorias de Configurações (padrão: Juros, Tarifas bancárias, IOF). Não há depreciação. O resultado final é igual ao do DRE atual. Conferir se a lista de categorias financeiras está certa.
   - **Desfazer junção de cupom:** o lançamento volta ao que era, os criados na divisão vão para a lixeira e o cupom volta para "Para confirmar".
   - **Relatório semanal:** os shows contados são os confirmados (verdes). O resultado de cada show é total menos comissão menos despesas do show, sem o rateio de custo fixo. As "maiores despesas" são todas as despesas da semana, por isso não fecham com as despesas dos shows.
   - **Para ligar a leitura do cupom na produção:** cadastrar a chave `ANTHROPIC_API_KEY` nas variáveis de ambiente da Vercel. Sem ela, o cupom vai para "Para confirmar" e é preenchido à mão.
   - **Custo:** conferir o custo real por cupom no uso do mês (Configurações). A meta é menos de R$ 0,01 por cupom. O limite é de 300 leituras por mês; se precisar de mais, é só pedir para aumentar.
   - **Relatório de comissões:** shows marcados "sem financeiro" ficam fora. Confirmar junto com os itens 34 e 40.
   - **Banco de desenvolvimento:** ficaram lançamentos e movimentos de teste (fictícios), como "Posto Exemplo (teste cupom)" e "Teste T9". Podem ser apagados quando quiser.
   - **"Pago por" fora das contas atrasadas:** a despesa paga por uma pessoa não aparece em "contas atrasadas" nem no aviso diário, porque já fica em "A reembolsar". Se preferir que apareça, é só pedir.
   - **Pontos conhecidos, sem urgência:**
     - adiantamento com data anterior ao início do controle é descontado duas vezes no saldo. Só importa na hora de começar o uso: lançar adiantamentos a partir da data de início;
     - o aviso de cupom no celular segue a mesma chave dos avisos de "contas". Quem desligar os avisos de contas também deixa de receber os de cupom;
     - o limite de 300 leituras por mês pode passar em 1 ou 2 se várias fotos chegarem no mesmo segundo.

44\. Pagamento de funcionário (nova aba no Financeiro) e Cadastro de Empresário/Sócio, plano escrito em `PLANO_FUNCIONARIOS_E_EMPRESARIO.md` (09/12/2026). O que depende do dono:
   - **Pagamento de funcionário (Entrega A, plano pronto, aguarda aprovação):** aba "Pagamento de funcionário" no grupo Lançar, com salário do mês (modelo recorrente existente, categoria Equipe, subcategoria da função), adiantamentos em aberto e reembolsos. Nenhuma decisão nova necessária além da aprovação do plano.
   - **Cadastro de Empresário/Sócio (Entrega B, só planejamento, não implementar sem decisão):**
     - o sócio é uma `pessoa` com função "Sócio/Empresário" ou tabela própria?
     - o investimento aceita somente dinheiro ou também bens (equipamento, veículo)? Como se registra bens?
     - a participação é fixa em percentual (ex.: 50%) ou muda com novos aportes?
     - o "50% da carreira" incide sobre o que: cachê líquido, lucro após custos fixos ou receita bruta?
     - pode haver vários sócios com percentuais diferentes, ou só um?
     - como se paga a participação: distribuição mensal (pró-labore de sócio), anual, ou desconto direto no cachê do show?
     - o DRE para investidor existente já serve para o sócio, ou precisa de um relatório por sócio?

45. Pivot para CRM da agencia multi-artista (decisao do dono, 10/12/2026). O sistema deixa de ser "para um artista (voce)" e passa a ser CRM da agencia, com varios artistas cadastrados, varios usuarios e regime tributario por entidade. Decisoes tomadas:
   - Multi-artista: pessoa com funcao "Artista" recebe regimeTributario, documento (CNPJ/CPF), percentualAgencia (comissao da agencia). evento recebe artistaId. A agencia continua sendo uma unica empresa (caixa PJ unico), mas lancamentos e relatorios podem ser filtrados por artista.
   - Regime tributario (resolve item 3): nao e mais um unico regime para a agencia. Cada artista/entidade tem o seu (MEI, Simples, Presumido, Real). O imposto e calculado por uma funcao parametrizada pelo regime, nao por aliquota fixa unica. A "Aliquota de imposto sobre o cache" da Configuracao vira fallback para a agencia quando nao houver regime definido.
   - Vendedor pode usar Financeiro pessoal (resolve item 35 parcialmente): o vendedor continua bloqueado do Financeiro PJ da agencia, mas ganha acesso ao escopo pessoal_pf (caixa PF, lancamentos PF, categorias PF) para calcular vendas, gastos e lucro pessoal. Permissoes sao por escopo, nao por modulo inteiro.
   - Divisao de lucros / repasse ao artista (resolve item 44 Entrega B): nao e mais 50% fixo global. Cada artista tem percentual de comissao da agencia por contrato (percentualAgencia). O repasse artista<-agencia e um lancamento tipo transferencia (ou despesa dedicada), auditavel, com percentual do contrato. Varios socios/artistas com percentuais diferentes sao permitidos.
   - Relatorios: DRE para investidor passa a aceitar filtro por artista e por regime; relatorio por artista e o mesmo DRE filtrado, nao um relatorio novo.
   - Permissoes multi-tenant: financeiro por escopo (pj/pf) e, no PJ, por artista. Vendedor ve so o proprio PF e (se liberado) shows da propria carteira.
   - Fases de implementacao: (1) schema: enum regime_tributario, campos em pessoa, artistaId em evento, migration + seed; (2) servico de imposto por regime + filtro de artista no DRE; (3) repasse/divisao de lucros; (4) habilitar financeiro PF para vendedor + permissoes por artista; (5) telas de cadastro de artista, selecao de artista ativo, relatorio por artista.
   - O que NAO muda: caixa PJ unico da agencia, auditoria imutavel, valores em centavos, nada excluido fisicamente, vendedor nao acessa Financeiro PJ da agencia.

46. Resoluções do dono (10/12/2026) — revisão item a item:
   - Item 2: Resolvido. Não existe média fixa. O sistema informa quantos shows tem por mês (dashboard/relatório).
   - Item 3: Resolvido. Regime tributário cadastrado por artista individualmente (MEI, Simples, Presumido, Real).
   - Item 4: Desconsiderado. Faturamento real de 2026 não existe.
   - Item 5: Removido. Contador, internet, Starlink, operadora = despesas comuns.
   - Item 6: Mantido como pendência. Pró-labore ainda não definido.
   - Item 7: Resolvido. Reserva empresarial = função, não pendência. Usuário escolhe onde criar (caixa PJ, Inter, etc.).
   - Item 8: Pendência real. Escolher agregador de Open Finance e ensinar a conectar.
   - Item 9: Removido. Colaborador/R$ 2.500 = despesa normal.
   - Item 10: Resolvido. Modelo de contrato não é pendência bloqueante. Será parte do cadastro do artista.
   - Item 11: Mantido. Parecer jurídico sobre dados da agência.
   - Item 12: Removido. Skills instaladas.
   - Item 13: Já resolvido (logo).
   - Item 14: Resolvido. Riders/room list/flight list = fácil resolver depois em Configuração.
   - Item 15: Pendência real. Pluggy: criar conta e configurar.
   - Item 16: Pendência real. Inter Empresas.
   - Item 17: Pendência real. Sicredi PJ.
   - Item 18: Pendência real. Viacredi OFX.
   - Item 19: Pendência real. Notificações push (VAPID).
   - Item 20: Pendência real. Supabase redirect URLs.
   - Item 21: Resolvido. Sistema sugere categorias PJ/PF por inteligência.
   - Item 22: Resolvido. Pós-venda = sugestão (60 dias), não regra.
   - Item 23: Resolvido. Contrato também em PDF.
   - Item 24: Mantido (não bloqueante). Importação System One.
   - Item 25: Mantido (parte do 24).
   - Item 26: Resolvido. Proteção contra duas importações funciona.
   - Item 27: Pendência real. Pluggy testes.
   - Item 28: Pendência real. Busca diária de movimentos (cron).
   - Item 29: Resolvido. Regras de conciliação definidas.
   - Item 30: Pendência real. Extrato CSV com dados reais.
   - Item 31: Resolvido. Relatórios vendedor/produção.
   - Item 32: Resolvido. Previsão de caixa.
   - Item 33: Resolvido. Relatórios semana.
   - Item 34: Resolvido. Minhas vendas e comissões.
   - Item 37: Resolvido. Simulador de consórcio.
   - Item 38: Resolvido. Imóvel = despesa comum.
   - Item 39: Resolvido. Exportações e resumo semanal.
   - Item 40: Resolvido. Fechamento Bloco A = zerar dados + wizard de onboarding + convite de pessoas.
   - Item 41: Mantido. Revisão final Bloco A (LGPD).
   - Item 42: Mantido. Publicação.
   - Item 43: Mantido. Bloco B (automação).
   - Item 44: Resolvido. Pagamento de funcionário (Entrega A) implementado. Cadastro de Empresário/Sócio (Entrega B) resolvido pelo pivot multi-artista.
   - Item 45: Pivot para CRM da agência multi-artista (plano em PLANO_AGENCIA_MULTI_ARTISTA.md).
