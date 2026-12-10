# Fase "Pronto para uso real": o que vai ser feito

Resumo de tudo o que conversamos, organizado pelas áreas do sistema, na ordem em que você usa.
Versão de 03/12/2026. O detalhamento técnico continua em `checkup-uso-real.md`.

**Como ler:**
- Cada item é algo que **vai ser feito**, já decidido por você.
- As ideias minhas que ainda dependem do seu "sim" estão separadas, numeradas, na seção 9.
- Cada item está marcado como **Novo** ou **Muda**. "Muda" quer dizer que já existe e vai ser ajustado.

---

## 1. Entrada e acessos

### 1.1 Sistema fechado
- Não existe tela de "cadastre-se". Só você, como administrador, adiciona pessoas.
- **Novo:** só recebe acesso quem tem a ficha completa. O botão "Dar acesso" aparece quando a ficha estiver preenchida.
- A própria pessoa cria a senha pelo convite por e-mail. Você não cria senha para ninguém, e o 2FA continua obrigatório.

### 1.2 Pessoas (aba nova no menu)
- **Grupos:** Artistas, Vendedores, Equipe técnica, Dançarinas e Produção. Você cria, renomeia e reordena os grupos, e arrasta pessoas de um para outro.
- **Ficha completa de cada pessoa:**
  - nome completo e nome artístico;
  - função, que você cria na hora com "+";
  - CPF, RG e nascimento;
  - e-mail, WhatsApp e endereço;
  - contato de emergência;
  - Pix;
  - observações, como restrição alimentar;
  - foto.
- **Com ou sem login:** o João Gabriel, por exemplo, fica cadastrado sem acesso ao sistema.
- CPF e RG aparecem mascarados para quem não é administrador nem de Produção.

### 1.3 Papéis e permissões
- **Muda:** os papéis deixam de ser fixos. Você cria os seus, como "Filmmaker" ou "Sócio".
- Cada papel define, por área, se a pessoa tem acesso **nenhum**, **ver** ou **editar**. As áreas são:
  - Financeiro;
  - CRM;
  - Agenda;
  - Produção;
  - Relatórios comerciais;
  - Relatórios financeiros;
  - Assistente.
- **Regra dos relatórios:**
  - **Relatórios comerciais:** vendas, funil e shows. O vendedor vê só a própria carteira.
  - **Relatórios financeiros:** exigem também acesso ao Financeiro.
- Também dá para ajustar uma pessoa sem criar outro papel. Exemplo: "Vendedor + Relatórios comerciais".

### 1.4 Atividade (só o administrador)
- Linha do tempo de quem entrou, criou, editou, apagou ou exportou, com filtros.
- Aparelhos conectados de cada pessoa, com o botão **Desconectar**.

### 1.5 Minhas configurações (cada usuário tem a sua)
- **Perfil:** nome, nome curto, foto e telefone.
- **Segurança:** a própria pessoa troca a senha e o app do 2FA, e pode "Sair dos outros aparelhos".
- **Tempo até bloquear sem uso:** cada pessoa escolhe o seu. Os limites são **até 2 h para os outros e até 8 h para o administrador**.
- **Notificações:** quais avisos, por onde (celular, computador, e-mail) e horário de silêncio.
- **Aparência:** tema, tamanho do texto, lista compacta ou confortável.
- **Preferências:**
  - tela inicial;
  - PJ ou PF ao abrir;
  - ocultar saldos;
  - **visão da agenda**: calendário ou cascata.

---

## 2. Configurações (só o administrador), divididas por seções
| Seção | O que tem |
|---|---|
| Empresa e impostos | Regime tributário, alíquota, CNPJ, endereço, contador |
| Pessoal | Pró-labore, reserva empresarial |
| Financeiro | Data de início, saldos de abertura, contas, cartões, categorias, centros de custo |
| Documentos e modelos | Nome para documentos, nome de exibição, contratos, fichas, riders, modelos de relatório |
| Produção | Room list, flight list e checklist padrão |
| CRM e vendas | Etapas do funil, prazos, raio da dobra, simulador, **comissão padrão da agência (20%)** |
| Pessoas e acessos | Grupos, funções, papéis, limite de sessão |
| Notificações | Horário dos avisos |
| Assistente | Limite e uso |
| Lixeira | Quantos dias guardar (padrão: 30) |

- **Muda:** contador (o valor pago), internet, Starlink, operadora e ajuda de aluguel saem das configurações e viram **despesas fixas** normais.
- **Novo:** cada tipo de modelo pode ter vários (ex.: "Rider clube" e "Rider festival"), com um marcado como padrão.
- **Novo:** em toda lista, o "+" na própria caixinha cria, renomeia e arquiva itens sem sair da tela.

---

## 3. Começar do zero, com os seus dados

### 3.1 Sem exemplos
- O sistema de verdade começa vazio. Os dados fictícios ficam só no ambiente de teste.
- Saem os textos de exemplo dos riders e da room list. O que faltar aparece como "a preencher".
- **Seu nome em todo lugar, abreviado conforme o espaço:**
  - Painel: "Olá, Christian";
  - menu: "Christian R. André";
  - documentos: "Christian Ricardo André".

### 3.2 Data de início do controle
- "O controle financeiro começa em [data]", separado para PJ e PF. Se ficar vazio, conta desde sempre, para quem quiser lançar o passado.
- Saldo de abertura de cada conta nessa data.
- Shows anteriores viram histórico: ficam na agenda e no CRM, sem financeiro.
- **Parcelas de shows já vendidos: um check por parcela** ("Recebi parcela 1 ☑ · parcela 2 ☐").
  - **Marcada:** fica no histórico do show, mas não entra no caixa.
  - **Desmarcada:** vira "a receber" normal.
  - A comissão acompanha a parcela.
- Fatura de cartão já aberta entra como um lançamento único, "Fatura anterior ao controle".

### 3.3 Lixeira
- Ícone de lixeira em tudo. Ao apagar, aparece **"Apagado. Desfazer"**.
- Tela da Lixeira:
  - restaurar;
  - apagar para sempre (só o administrador, com confirmação);
  - guarda 30 dias, e esse prazo pode ser mudado;
  - o que estava ligado volta junto.
- "Cancelar show" continua separado. Show cancelado é histórico; a lixeira é para o que foi lançado errado.
- **Editar e apagar datas** de shows e de lançamentos.

---

## 4. Financeiro

### 4.1 Lançar rápido
- **Muda:** "Novo lançamento" ganha atalhos: Receita · Despesa · Compra no cartão · Transferência · **Foto do comprovante**.
- **Novo:** receitas que não vêm de show: Distribuição musical, Venda de equipamento, Publicidade e parcerias, Licenciamento.

### 4.2 Categorias fáceis
- A categoria é sugerida pela descrição. Exemplo: "gasolina ipiranga" vira Combustível.
- Campo com autocompletar, e **"+ Criar 'Pedágio'"** direto no campo.
- Juntar categorias duplicadas e arquivar as que não usa.
- Categorias de viagem prontas:
  - Combustível;
  - Pedágio;
  - Alimentação;
  - Hospedagem;
  - Manutenção do veículo;
  - Estacionamento;
  - Equipamento;
  - Transporte por aplicativo.

### 4.3 Centros de custo e rateio
- Cada show já é um centro de custo. Você cria outros, como Carro, Estúdio ou "Turnê Sul jan/27".
- O sistema **sugere** o centro de custo, e você confirma.
- **Rateio de um gasto entre vários shows:**
  - vem sugerido **em partes iguais**, e você pode mudar para "pelo cachê" ou manual, em valor ou %;
  - no fim de semana com 3 datas, a sugestão já vem dividida pelas três.
- Na tela do show, o bloco **"Gastos do show"** mostra cada gasto e a parte do rateio.

### 4.4 Cartões
- **Crédito PJ:**
  - a fatura atual vai **somando ao vivo** com as compras sincronizadas;
  - mostra quanto do limite já foi usado e quanto da fatura é de shows;
  - avisa quando estiver perto do limite.
- **Compra parcelada:** cada parcela cai na fatura do mês dela. Na margem do show conta o valor total.
- **Débito:** sai na hora da conta ligada ao cartão.
- O show aparece como centro de custo na compra e na fatura.

### 4.5 Foto do comprovante (leitura por IA)
- **Como funciona:**
  - você tira a foto no celular, e funciona mesmo sem internet (envia depois);
  - o sistema lê valor, data, estabelecimento e **forma de pagamento**: final do cartão vira o cartão cadastrado; Pix ou débito vira a conta;
  - **itens separados por categoria** (gasolina, lanche, óleo), com o centro de custo sugerido.
- **Confirmação:**
  - chega uma notificação: "Cupom de R$ 287,40 lido. Confirmar?";
  - o cupom fica na lista **"Para confirmar"**, e **nada entra sem o seu ok**.
- **Quem envia:** a Produção pode enviar cupons sem ver o Financeiro.
- **Custo mínimo:**
  - usa o modelo mais barato e a foto reduzida, a menos de R$ 0,01 por cupom;
  - foto repetida não é lida de novo;
  - nunca troca sozinho por um modelo mais caro;
  - tem limite de leituras por mês.

### 4.6 Sem duplicidade
- O mesmo gasto que chega pela foto, pela fatura e pelo banco vira **um lançamento só**, juntado sozinho.
- O Pix de cachê que chega quita a parcela prevista. Não vira uma receita nova.
- O sistema só pergunta quando há dúvida de verdade, como dois candidatos ou valor diferente.
- Se juntar errado, um toque desfaz.

### 4.7 Reembolso e adiantamento
- "Pago por João Gabriel" gera um "A reembolsar" para ele.
- Adiantamento de viagem: os gastos são abatidos e o sistema mostra o saldo a devolver ou a completar.

### 4.8 Buscar e filtrar gastos
- Filtros:
  - período;
  - categoria;
  - centro de custo;
  - show;
  - cartão ou conta;
  - forma de pagamento;
  - pessoa;
  - etiqueta.
- O resultado mostra o total, o gráfico por categoria e a lista.
- Você salva filtros e exporta em PDF ou planilha.

---

## 5. Agenda e shows

### 5.1 Valor do show: cachê × ajuda de custo
- **Muda:** o show passa a ter três números:
  - **Valor total da data:** 9.000;
  - **Ajuda de custo:** 1.800;
  - **Cachê artístico:** 7.200, calculado sozinho.
- **Comissão da agência só sobre o cachê:** vem **20% por padrão** e é editável em cada show (10, 20, 30...).
  - 20% × 7.200 = **R$ 1.440**. Hoje o sistema calcula errado, sobre os 9.000.
- **Repasse da agência:** 9.000 − 1.440 = **R$ 7.560**. A ajuda volta inteira. Confirmado por você.
- Na tela do show aparece "Ajuda recebida × gasto real de viagem": sobrou ou faltou.
- A importação do System One, o simulador e o "Novo show" passam a pedir a ajuda de custo.
- Shows antigos ficam como estão até você corrigir.

### 5.2 Visões da agenda
- **Calendário continua o padrão**, do jeito que está.
- **Novo:** a opção **"Cascata"**, uma lista corrida de datas, uma embaixo da outra. Ela vem por padrão **só com as datas fechadas (verdes)**, com a opção de mostrar reservas e canceladas também.
- Cada pessoa escolhe a visão que prefere, e o sistema lembra (seção 1.5).
- **Muda:** a explicação das cores sai do texto embaixo do título e vira uma **mini legenda** fixa, ao lado dos botões da agenda:
  - ● Confirmado;
  - ● Reserva com prazo;
  - ● Cancelado.

  Cada cor tem o nome escrito ao lado, para não depender só da cor.

### 5.3 Equipe adicional (dançarina, filmmaker, iluminador)
São dois caminhos, e os dois dão no mesmo lugar.
- **Pela tela do show:** em "+ Adicionar", você escolhe a pessoa e o valor. A despesa prevista é criada sozinha:
  - categoria "Equipe do show";
  - centro de custo: o show;
  - o Pix da pessoa já preenchido.
- **Pelo financeiro:** uma despesa "Equipe do show" com o show como centro de custo **aparece sozinha** na equipe do show e no relatório.
- Valor padrão por função (ex.: Iluminador R$ 400), opcional e editável.

### 5.4 Produção
- **Muda: shows separados por mês.** Hoje os cartões ficam soltos nas colunas Sem ficha, Em edição e Pronta.
  - Acima do quadro entram botões com os meses: **Todos · Dezembro · Janeiro · Fevereiro...**
  - Um toque em um mês mostra só os shows dele.
  - Em **Todos**, que é a visão padrão, cada coluna separa os cartões por mês, com um título no meio: "Dezembro", depois "Janeiro".
  - Os botões mostram só os meses que têm show, e o mês atual aparece primeiro.
- **Muda: barra "pronto para o show" de 0 a 100% em cada cartão.**
  - Hoje a barrinha conta só o checklist. Ela passa a contar **os campos obrigatórios e o checklist juntos**.
  - Exemplo: 3 obrigatórios e 7 itens de checklist somam 10 itens; com 8 feitos, a barra mostra **80%**.
  - Embaixo da barra aparece o número e o que falta: "80% · faltam 2".
  - A barra fica amarela até completar e verde com **"100% · Pronto"**.
  - A mesma barra aparece no topo da ficha do show e vai enchendo enquanto você preenche.
- **Room list:**
  - quantos quartos quiser;
  - quantas pessoas quiser por quarto;
  - tipo de quarto "outro";
  - as vagas são preenchidas com pessoas cadastradas.
- **Flight list e equipe do show:** escolhem pessoas cadastradas. Nome, CPF e nascimento vão sozinhos para o documento.
- **Duplicar show:** mesma casa, outra data.

---

## 6. Relatórios

### 6.1 Gerador de relatórios
Você escolhe o tipo e o período, vê a prévia e baixa em **PDF** (com o layout padrão) ou **planilha**.

**Financeiros:**
- Extrato real;
- Balanço do período;
- Gastos por categoria e por centro de custo;
- DRE.

**Comerciais:**
- vendas;
- funil e conversão;
- shows por cidade e por contratante;
- comissões.

### 6.2 DRE para investidor
- Versão de apresentação, da receita bruta até o resultado, passando por margem e EBITDA.
- Comparação de 12 meses e "este ano × ano passado".
- Planilha **com fórmulas**, além do PDF.

### 6.3 Relatório semanal (PDF de 1 página)
- Fica em **Relatórios → Semanal** e também no botão "Baixar PDF" do resumo do Painel.
- **Conteúdo:**
  - **números da semana:** total, comissão da agência, despesas e resultado;
  - **por show:** total, ajuda, cachê, comissão, despesas e resultado;
  - **viagem × ajuda de custo:** "ajuda 1.800 × viagem 1.310 = sobrou 490";
  - **equipe adicional:** cada pessoa e o valor;
  - maiores despesas por categoria e comparação com a semana anterior;
  - **próxima semana:** shows, contas a pagar e o repasse da quarta.

---

## 7. CRM
- Os relatórios comerciais em PDF (seção 6.1).
- O resto do CRM depende das suas escolhas na seção 9.

---

## 8. Ordem de entrega (uma fase, em 3 blocos)
| Bloco | O que entra | Por que nessa ordem |
|---|---|---|
| **A. Base** | Seções 1, 2 e 3, as seções 4.1 a 4.4 e 4.8, e a seção 5 inteira | Tudo depende de pessoas, permissões e dados limpos. A comissão corrige um erro de valor. |
| **B. Automação** | Seções 4.5 a 4.7 (foto, sem duplicidade, reembolso) e a seção 6 (relatórios) | Precisam da base pronta |
| **C. Extras** | Os 18 itens da seção 9 | Dependem da base e dos relatórios |

Cada bloco termina com os testes, um resumo e a sua aprovação antes de seguir.

---

## 9. Extras aprovados (Bloco C), com os seus ajustes
Você aprovou as 18 sugestões em 03/12/2026.

**Financeiro**
1. Duplicar lançamento e editar vários de uma vez (categoria, centro de custo, status).
2. Regras automáticas de categoria: "tudo que vier IPIRANGA → Combustível", confirmadas uma vez.
3. Alerta de orçamento por categoria: "Combustível passou de 80% do mês".
4. Recibo em PDF do cachê recebido para o contratante. No futuro, nota fiscal de serviço (NFS-e).
5. Diária da equipe: valor fixo por dia de viagem para alimentação.

**Relatórios**

6. Modelos de relatório salvos, com envio automático por e-mail no dia 1 de cada mês.
7. Relatório semanal enviado sozinho **toda segunda às 8 h**, por notificação, com o PDF.
   - Destaque para **o que vai entrar**: a programação dos repasses de quarta-feira da agência, com data e valor, e as outras contas a receber.

**Agenda e shows**

8. Roteiro do dia: uma página por show com horário de saída, passagem de som e show, endereço, hotel, voo, contato do contratante e quem vai. Sai como link ou PDF para mandar no grupo da equipe, sem precisar de login.
9. Shows confirmados no **Google Agenda e no iPhone**, sem valores. Atualiza sozinho quando um show muda ou é cancelado.
10. Acerto pós-show: cachê combinado, extras, descontos e o que o contratante reembolsa, com um campo de **observação** para o que foi combinado no dia.

**CRM**

11. Próxima atividade em cada negociação. As negociações sem próximo passo ficam destacadas.
12. **Mensagens prontas para WhatsApp**, escritas por você e sem IA: proposta, cobrança do sinal, confirmação, pós-show...
    - Cada modelo preenche sozinho o nome do contratante, a data, a cidade e o valor.
    - **Envio com 1 toque** (decidido em 03/12/2026): abre o seu WhatsApp Business com o texto pronto, e você aperta enviar. Não tem custo nem aprovação da Meta.
    - O envio fica registrado na linha do tempo do cliente (item 15).
    - A integração oficial com a API da Meta, que permite disparo para vários contratantes, fica para um projeto futuro, aproveitando os mesmos modelos.
13. Link público de datas livres:
    - **antes de gerar, você escolhe os meses** (ex.: só março);
    - o link mostra só as datas livres desses meses, e o resto não aparece;
    - o link expira, e você pode desativá-lo;
    - o contratante pede uma data, e o pedido entra como lead.
14. Previsão ponderada: valor × chance de cada etapa do funil.
15. Linha do tempo do cliente: shows, negociações, mensagens e pagamentos juntos.

**Uso geral**

16. Busca global no topo, para achar show, cliente ou lançamento de qualquer tela.
17. Atalhos de teclado:
    - os mais comuns já vêm prontos (ex.: N = novo lançamento, / = busca, ? = lista de atalhos);
    - uma tela em Minhas configurações para cada pessoa mudar os seus.
18. Avisos de "a configurar" no Painel, com o link direto, para guiar o primeiro uso.
