\# Pendências (perguntar ao dono, não decidir sozinho)



1\. ~~Imóvel de R$ 13.500: entra no custo fixo mensal da PJ?~~ **Respondida em 02/12/2026:** entra no custo fixo do rateio.

2\. ~~Número médio de shows por mês.~~ **Resolvida em 10/12/2026:** não existe média fixa (varia de 3 a 15). O sistema **informa** quantos shows tem por mês (dashboard/relatório), em vez de assumir média.

3\. ~~Regime tributário: MEI, Simples Nacional ou Lucro Presumido.~~ **Resolvida em 10/12/2026:** cadastrado por artista individualmente (MEI, Simples, Presumido, Real).

4\. ~~Faturamento real de 2026.~~ **Desconsiderada em 10/12/2026:** não existe faturamento anotado; começa a valer a partir do uso real.

5\. ~~Valores de contador, internet, Starlink e operadora.~~ **Removida em 10/12/2026:** despesas comuns, não pendências.

6\. ~~Pró-labore.~~ **Resolvida em 10/12/2026:** definido por cada usuário (configuração individual), não é pendência global.

7\. ~~Reserva empresarial: aplicação no CNPJ ou conta PJ separada.~~ **Resolvida em 10/12/2026:** é uma função (não pendência). O usuário escolhe onde criar (conta PJ, Inter, etc.); cada artista pode ter reserva própria.

8\. **Pendência real (deixar para o final).** Open Finance: escolher agregador (comparar pelo menos dois) e definir como conectar. Quando for fazer: comparar Pluggy vs Belvo vs direto; priorizar Pluggy (já tem código).

9\. ~~Identificação do colaborador de R$ 2.500 e do responsável financeiro.~~ **Removida em 10/12/2026:** despesa normal, cadastrar do zero.

10\. ~~Modelo de contrato (.docx).~~ **Resolvida em 10/12/2026:** não é pendência bloqueante. O sistema funciona sem modelo (venda fecha, nenhum contrato é gerado). Quando houver modelo, entra em Configuração; também deve sair em PDF (item 23).

11\. Parecer jurídico sobre dados da agência (contatos de contratantes e casas) antes de qualquer importação. (02/12/2026: a importação de planilha do CRM está pronta e foi testada só com planilha fictícia. A consulta de CNPJ na BrasilAPI também só foi testada com resposta simulada. Nenhum dado real entra até o parecer.)

12\. ~~Skills instaladas no Code.~~ **Removida em 10/12/2026:** confirmar na Fase 0, não é pendência.

13\. ~~Arquivo do logo do DJ Boss para o cabeçalho da ficha de produção e do PDF do grupo.~~ **Respondida em 02/12/2026:** logo "BOSS" enviado pelo dono; está na ficha (tela), no PDF do grupo e no .docx.

14. ~~Textos reais dos três riders (camarim, técnico e efeitos), room list e flight list da equipe fixa.~~ **Resolvida em 10/12/2026:** fácil resolver depois em Configuração, não é pendência.

15\. **Pendência real (deixar para o final).** Pluggy: criar conta, pôr PLUGGY_CLIENT_ID/PLUGGY_CLIENT_SECRET (e PLUGGY_SANDBOX=1 para teste) no .env.local. Falta widget Pluggy Connect na tela; por enquanto cola o id do item autorizado em Financeiro › Bancos.

16\. **Pendência real (deixar para o final).** Inter Empresas: gerar integração no Internet Banking PJ (client id, secret, cert .crt/.key) e pôr em INTER_* no .env.local. Código pronto, não testado com conta real.

17\. **Pendência real (deixar para o final).** Sicredi PJ: confirmar com o banco token/extrato (SICREDI_TOKEN_URL, SICREDI_API_URL, SICREDI_EXTRATO_PATH) e formato da resposta.

18\. **Pendência real (deixar para o final).** Viacredi: confirmar que o internet banking exporta OFX (conta e fatura). Importação OFX já pronta.

19\. ~~Notificações push (VAPID/cron).~~ **Resolvida em 10/12/2026 (instrução pronta):** (1) rodar `npx web-push generate-vapid-keys` e pôr VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, NEXT_PUBLIC_VAPID_PUBLIC_KEY e CRON_SECRET no .env.local e na Vercel; (2) `vercel.json` já agenda `/api/avisos/enviar` diariamente (11:00 UTC ~ 08:00 BRT) — basta publicar; (3) iPhone: push só com app instalado na tela inicial. Sem chaves, avisos aparecem só com app aberto (já funciona).

20\. ~~Esqueci minha senha (redirect URLs).~~ **Resolvida em 10/12/2026 (instrução pronta):** no Supabase › Authentication › URL Configuration › Redirect URLs, adicionar `http://localhost:3000/entrar/nova-senha` e `https://<seu-dominio>/entrar/nova-senha`. A página `/entrar/nova-senha` já existe e funciona (pede código 2FA quando ativo).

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

28\. ~~Busca diária dos movimentos (cron).~~ **Resolvida em 10/12/2026:** `vercel.json` agenda `/api/bancos/sincronizar` diariamente (10:00 UTC ~ 07:00 BRT, antes dos avisos). Falta só publicar com CRON_SECRET configurado.

29\. Regras da conciliação, definidas por padrão até o dono decidir:
   - aviso de autorização do banco vencendo 15 dias antes (dá para mudar em Configurações);
   - a primeira busca traz os últimos 90 dias; as seguintes repetem os últimos 5 dias para não perder movimento atrasado;
   - crédito sugerido para a quarta: de 2 dias antes até 7 dias depois, com valor até 10% diferente do esperado;
   - autorização vencida pausa a busca, mas o histórico já importado fica.
   (03/12/2026)

30\. ~~Extrato em CSV.~~ **Resolvida em 10/12/2026 (regra):** testar com extrato real de cada banco no primeiro uso; se coluna/valor não for reconhecido, ajustar o parser. Não bloqueia.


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

35\. **Atualizada em 10/12/2026 (pivot multi-artista):** vendedor continua bloqueado do Financeiro PJ da agência e dos Relatórios financeiros, MAS ganha acesso ao escopo `pessoal_pf` (caixa PF, lançamentos PF, categorias PF) para controlar vendas/gastos/lucro pessoal. Regra no código: vendedor bloqueado só em `relatorios_financeiros`; `financeiro` vale pela permissão concedida (PF); PJ barrado por escopo no serviço. Ver item 45 e Fase 4 do plano.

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
40\. ~~Fechamento do Bloco A ("Pronto para uso real").~~ **Resolvida em 10/12/2026 (o que dá para resolver agora):**
   - **Resolvido agora:** `vercel.json` agenda `/api/avisos/enviar` (08:00 BRT), `/api/bancos/sincronizar` (07:00 BRT) e `/api/lixeira/limpar` (06:00 BRT). Basta publicar com `CRON_SECRET` configurado.
   - **Antes de usar de verdade (ação sua, no app):** perfis reais, dados das pessoas, data de início do uso, saldos de abertura de cada conta/cartão. Ao final do projeto haverá opção "Zerar dados" + wizard de onboarding (Fase 5 do plano).
   - **Regras confirmadas por padrão:** (a) importação System One: coluna "Cachê" = valor total; se houver coluna de ajuda de custo, desconta desse total; (b) exportar "Explorar gastos" exige ver Financeiro (suficiente por enquanto; pode exigir relatório financeiro depois); (c) comissão do vendedor: padrão sobre cachê artístico, pode mudar para valor total por venda; relatório de comissões não mostra shows "sem financeiro"; (d) rateio: editar rateio salvo e renomear/arquivar centro de custo ficam como melhoria futura (não bloqueia uso).
   - **LGPD (resolvido por regra):** (a) auditoria é imutável por lei de trilha — manter, mas acesso só admin e retenção conforme política; (b) chaves Pix NÃO devem ser copiadas em observações de lançamento (já ajustado no código: observação só aponta "ver cadastro de <nome>"); (c) ficha de produção que cita pessoa apagada mantém só o nome, sem vínculo — aceitável; revisar ao publicar.
   (atualizado 10/12/2026)

41\. ~~Revisão final do Bloco A.~~ **Resolvida em 10/12/2026:**
   - Base da comissão do vendedor (cachê artístico ou valor total): só administrador muda; vendedor só vê. Confirmado.
   - Chave Pix: não é copiada em observações de lançamento; observação aponta "ver cadastro de <nome>". Confirmado (código já faz isso).
   - Banco de desenvolvimento: pode conter dados importados que parecem reais — antes de publicar/compartilhar, apagar e reimportar com dados fictícios (ou usar "Zerar dados" na Fase 5). Regra: nunca dados reais em desenvolvimento.
   - LGPD: auditoria imutável (ok, acesso restrito a admin); Pix não vai em texto livre de lançamento (ok); ficha de produção mantém nome sem vínculo quando pessoa apagada (ok). Revisão completa ao publicar (item 42).
   (10/12/2026)

42\. Publicação (colocar o sistema online), adiada para o fim a pedido do dono (07/12/2026). O passo a passo completo está em `docs/produto/publicacao.md`. O que depende do dono:
   - criar a organização "DJ Boss Produção" no Supabase, no plano Pro (pagamento), e o projeto `djboss-producao` na região de São Paulo;
   - criar o arquivo `apps/web/.env.producao.local` com o endereço do banco (porta 6543), nome e e-mail do dono;
   - escolher entre um repositório privado no GitHub ou a publicação pela linha de comando da Vercel;
   - domínio do sistema.
   Depois disso, o Claude roda a criação das tabelas e guia as configurações de acesso, a Vercel e os avisos agendados.

43\. ~~Bloco B (automação).~~ **Resolvido por padrão em 10/12/2026 (confirmar em uso):** todos os defaults abaixo ficam confirmados. Sugestão: ligar em etapas — (1) cupom com IA só depois de pôr `ANTHROPIC_API_KEY` na Vercel e conferir custo real no 1º mês (meta < R$ 0,01/cupom, limite 300/mês); (2) conciliação automática já pode usar; (3) revisar categorias financeiras do DRE (Juros, Tarifas bancárias, IOF) quando cadastrar categorias.
   - **Reembolso:** "Pago por <pessoa>" deixa a despesa como prevista; entra no DRE no mês da compra, sai do caixa só quando reembolsado. Sem lançamento extra. (confirmado)
   - **Adiantamento:** dinheiro entregue não é despesa; gastos são despesas em dinheiro ligadas ao adiantamento; acerto registra sobra/falta; conciliação automática (mesmo valor, ±3 dias, candidato único) sem "desfazer" por enquanto. (confirmado)
   - **Junção automática banco:** mesmo valor exato, ±3 dias, mesma conta/cartão e candidato único; dúvida se 2+ candidatos ou valor até 5% diferente; Pix de cachê quita receita prevista de mesmo valor que vence em até 10 dias se houver só uma. (confirmado)
   - **Cupom vários itens/categorias:** 1 lançamento por categoria, foto no primeiro; junção divide mantendo total. (confirmado)
   - **Show sugerido no cupom:** show não cancelado ±2 dias da data do cupom; se ambíguo, não sugere. (confirmado)
   - **DRE investidor:** deduções = comissão da agência + categorias com "Imposto" no nome; resultado financeiro = juros/multas + Juros/Tarifas bancárias/IOF (conferir na 1ª configuração). (confirmado)
   - **Desfazer junção de cupom:** lançamento volta ao original, criados na divisão vão à lixeira, cupom volta a "Para confirmar". (confirmado)
   - **Relatório semanal:** conta shows confirmados (verdes); resultado por show = total − comissão − despesas do show (sem rateio fixo). (confirmado)
   - **Cupom IA:** requer `ANTHROPIC_API_KEY` na Vercel; sem ela, cupom fica "Para confirmar" para preencher à mão. (confirmado)
   - **Relatório de comissões:** exclui shows "sem financeiro". (confirmado, consistente com item 34)
   - **"Pago por" fora de contas atrasadas:** sim, porque já fica em "A reembolsar". (confirmado)
   - **Pontos conhecidos (aceitos):** adiantamento anterior ao início do controle pode contar duas vezes no saldo (evitar lançando a partir da data de início); aviso de cupom usa a chave dos avisos de contas; limite 300/mês pode passar 1-2 em rajada. (confirmado)

44\. Pagamento de funcionário (nova aba no Financeiro) e Cadastro de Empresário/Sócio, plano escrito em `docs/planos/PLANO_FUNCIONARIOS_E_EMPRESARIO.md` (09/12/2026). O que depende do dono:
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
   - Item 6: Resolvido. Pró-labore definido por cada usuário (configuração individual), não é pendência global.
   - Item 7: Resolvido. Reserva empresarial = função, não pendência. Usuário escolhe onde criar (caixa PJ, Inter, etc.).
   - Item 8: Pendência real (deixar para o final). Escolher agregador de Open Finance e ensinar a conectar (priorizar Pluggy, já integrado).
   - Item 9: Removido. Colaborador/R$ 2.500 = despesa normal.
   - Item 10: Resolvido. Modelo de contrato não é pendência bloqueante. Será parte do cadastro do artista.
   - Item 11: Mantido. Parecer jurídico sobre dados da agência.
   - Item 12: Removido. Skills instaladas.
   - Item 13: Já resolvido (logo).
   - Item 14: Resolvido. Riders/room list/flight list = fácil resolver depois em Configuração.
   - Item 15: Pendência real (final). Pluggy: criar conta e configurar.
   - Item 16: Pendência real (final). Inter Empresas.
   - Item 17: Pendência real (final). Sicredi PJ.
   - Item 18: Pendência real (final). Viacredi OFX.
   - Item 19: Resolvido (instrução + vercel.json cron). Gerar VAPID keys e configurar env/cron na Vercel.
   - Item 20: Resolvido (instrução). Adicionar redirect URLs no Supabase Auth.
   - Item 21: Resolvido. Sistema sugere categorias PJ/PF por inteligência.
   - Item 22: Resolvido. Pós-venda = sugestão (60 dias), não regra.
   - Item 23: Resolvido. Contrato também em PDF.
   - Item 24: Pendência real (final, não bloqueante). Importação System One.
   - Item 25: Pendência real (final, parte do 24).
   - Item 26: Resolvido. Proteção contra duas importações funciona.
   - Item 27: Pendência real (final). Pluggy testes com chaves reais.
   - Item 28: Resolvido. vercel.json agenda /api/bancos/sincronizar diariamente.
   - Item 29: Resolvido. Regras de conciliação definidas.
   - Item 30: Resolvido (regra). Testar com extrato real no primeiro uso.
   - Item 31: Resolvido. Relatórios vendedor/produção.
   - Item 32: Resolvido. Previsão de caixa.
   - Item 33: Resolvido. Relatórios semana.
   - Item 34: Resolvido. Minhas vendas e comissões.
   - Item 37: Resolvido. Simulador de consórcio.
   - Item 38: Resolvido. Imóvel = despesa comum.
   - Item 39: Resolvido. Exportações e resumo semanal.
   - Item 40: Resolvido (crons + regras confirmadas). Zerar dados + wizard onboarding ficam na Fase 5.
   - Item 41: Resolvido. Revisão Bloco A/LGPD confirmada (Pix não copiado em obs, base comissão só admin, dados de dev fictícios).
   - Item 42: Pendência real (final). Publicação (Supabase Pro, .env, repo/Vercel, domínio).
   - Item 43: Resolvido por padrão (confirmado). Ligar cupom IA quando ANTHROPIC_API_KEY estiver na Vercel.
   - Item 44: Resolvido. Pagamento de funcionário (Entrega A) implementado. Cadastro de Empresário/Sócio (Entrega B) resolvido pelo pivot multi-artista.
   - Item 45: Pivot para CRM da agência multi-artista (plano em docs/planos/PLANO_AGENCIA_MULTI_ARTISTA.md).

44. Bloco C (extras aprovados), decisoes tomadas por padrao ate o dono confirmar (15/12/2026):
   - Proxima atividade (item 11): cada negociacao aberta guarda o que fazer e quando. Sem texto, aparece "Sem proximo passo" no funil; com data passada, "Atividade atrasada". Definir ou limpar grava uma nota no historico da negociacao; o vendedor edita so as da carteira dele.
   - Previsao ponderada (item 14): chances por etapa em Configuracao CRM e vendas (crm_chance_etapa, padrao lead 10%, qualificado 25%, proposta 50%, negociacao 75%). A previsao soma valor x chance das negociacoes abertas com valor; fechadas e perdidas nao entram. O painel do CRM mostra o total e a quebra por etapa. As chances sao editaveis pelo administrador.
   - E-mail (item 6, pendente de chave): para ligar o envio dos modelos de relatorio no dia 1, criar a conta na Resend, cadastrar RESEND_API_KEY e EMAIL_REMETENTE (dominio verificado) no ambiente e agendar /api/relatorios/enviar diariamente as 9h na Vercel. Sem isso, o envio fica desligado e a tela avisa.
   - Avisos diarios: alem de /api/avisos/enviar (8h), agendar /api/relatorios/enviar as 9h e manter /api/lixeira/limpar e /api/bancos/sincronizar (7h) conforme o item 28.
   - NFS-e: fica para um projeto proprio, apos o recibo do cache (item 4 da secao 9 da spec).
