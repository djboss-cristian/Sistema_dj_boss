# Check-up geral: tudo o que foi pedido para o uso real

Status de cada item: **[existe]** já está no sistema · **[ajustar]** existe, mas muda · **[novo]** a criar · **[sugestão]** ideia minha, entra só com o seu ok.
Detalhamento técnico. A versão organizada para leitura está em `fase-pronto-para-uso-real.md` (03/12/2026). Depois de aprovado, vira o documento da fase e o plano de execução.

---

## Parte 1. Acesso, pessoas e configurações (a base)

### 1.1 Sistema fechado
- **[existe]** Não há tela pública de cadastro. Só o administrador adiciona pessoas.
- **[ajustar]** No Supabase de produção, o cadastro público fica desligado (guia `publicacao.md`).
- **[novo]** Ninguém recebe acesso sem cadastro completo. O botão "Dar acesso" só aparece quando a ficha da pessoa está completa.
- **[existe]** A própria pessoa cria a senha pelo convite por e-mail, e o 2FA é obrigatório. Você não cria senha para ninguém.

### 1.2 Pessoas (área única, separada de Configurações)
- **[novo]** Aba **Pessoas** no menu, organizada em grupos que você controla:
  - grupos iniciais: Artistas, Vendedores, Equipe técnica, Dançarinas e Produção;
  - **criar, renomear e reordenar grupos**, e **arrastar pessoas** de um grupo para outro.
- **[novo]** Ficha completa de cada pessoa:
  - nome completo e nome artístico;
  - função, que você pode criar na própria caixinha com "+";
  - CPF, RG e data de nascimento;
  - e-mail, WhatsApp e endereço;
  - contato de emergência;
  - Pix;
  - observações, como restrição alimentar;
  - foto.
- **[novo]** **Com ou sem acesso:** o João Gabriel fica cadastrado sem login. "Dar acesso" envia o convite.
- **[novo]** CPF e RG ficam mascarados na tela e só aparecem para quem edita Produção ou é administrador. Apagar a pessoa apaga os dados dela (LGPD).

### 1.3 Papéis e permissões configuráveis
- **[ajustar]** Hoje os papéis são fixos: dono, financeiro, vendedor e produção. Passam a ser **papéis que você cria**. Exemplos: "Filmmaker", com acesso só à Produção (ver); "Sócio", só com Relatórios financeiros.
- **[novo]** Cada papel é um **pacote de acessos** por área, com nível nenhum / ver / editar:
  - Financeiro;
  - CRM;
  - Agenda;
  - Produção;
  - **Relatórios comerciais**;
  - **Relatórios financeiros**;
  - Assistente.
- **[novo]** Regra dos relatórios:
  - **Relatórios comerciais:** vendas, funil e shows. Quem é vendedor vê só a própria carteira.
  - **Relatórios financeiros:** DRE, extrato, gastos e fluxo. Exige **também** acesso ao Financeiro.
- **[existe]** Travas que continuam: o vendedor nunca acessa o Financeiro, e tudo é checado no servidor e no banco.
- **[novo]** Ajuste fino por pessoa, sem criar outro papel: "igual ao papel Vendedor, mais Relatórios comerciais".

### 1.4 Painel do administrador: "ver o que todo mundo está fazendo"
- **[novo]** Tela **Atividade**:
  - linha do tempo de cada pessoa (entrou, criou, editou, apagou, exportou), com filtros por pessoa, área e período;
  - **sessões ativas** de cada pessoa (aparelho, cidade aproximada, último uso), com o botão **Desconectar**.
- **[existe]** A auditoria já registra tudo isso. Falta a tela.

### 1.5 Minhas configurações (de cada usuário)
Modelo: as telas de conta do Google, do Slack e do Notion.
- **[novo] Perfil:** nome, nome curto (como o sistema chama você), foto e telefone.
- **[novo] Segurança:**
  - trocar senha;
  - trocar o app do 2FA;
  - aparelhos conectados, com "Sair de todos os outros".
- **[novo] Sessão:** "Bloquear depois de **[15 / 30 / 60 min / 2 h / 8 h]** sem uso". O administrador define o máximo permitido; por exemplo, você pode liberar até 8 h para você e até 1 h para os outros.
- **[novo] Notificações:**
  - quais avisos receber (vencimentos, cupom para confirmar, lead novo, hold vencendo);
  - por onde (celular, computador, e-mail);
  - **horário de silêncio**.
- **[novo] Aparência:**
  - tema claro / escuro / automático;
  - tamanho do texto;
  - lista compacta ou confortável.
- **[novo] Preferências:**
  - página inicial (Painel, Agenda ou Financeiro);
  - PJ ou PF ao abrir;
  - ocultar saldos por padrão.

### 1.6 Configurações gerais por seção (só o administrador)
- **[ajustar]** A tela única vira seções:

| Seção | Conteúdo |
|---|---|
| Empresa e impostos | Regime tributário, alíquota sobre o cachê, CNPJ, endereço, contador (nome e contato) |
| Pessoal | Pró-labore, reserva empresarial |
| Financeiro | Data de início, saldos de abertura, contas, cartões, categorias, centros de custo |
| Documentos e modelos | Nome para documentos, nome de exibição, modelos de contrato, de ficha e de relatório, riders |
| Produção | Room list padrão, flight list padrão, checklist padrão |
| CRM e vendas | Etapas do funil, prazos de lead e hold, raio da dobra, simulador |
| Pessoas e acessos | Grupos, funções, papéis e permissões, limite máximo de sessão |
| Notificações | Horário dos avisos diários |
| Assistente | Limite, modelo, política |
| Lixeira | Prazo de retenção |

- **[ajustar]** Contador (valor), internet, Starlink, operadora e ajuda de aluguel **saem das configurações** e viram **despesas fixas**.
- **[novo]** Padrão em todas as listas: o botão **"+"** na própria caixinha abre uma janelinha com os itens criados. Ali você cria, renomeia, reordena e arquiva sem sair da tela.
- **[novo]** Cada tipo de modelo pode ter **vários** (ex.: "Rider clube", "Rider festival"), com um marcado como padrão.

---

## Parte 2. Dados limpos e seguros

### 2.1 Lixeira
- **[novo]** Ícone de lixeira em todos os registros. Ao apagar, aparece o aviso **"Apagado. Desfazer"** por alguns segundos.
- **[novo]** Tela da Lixeira:
  - restaurar;
  - apagar para sempre (só o administrador, com confirmação);
  - prazo padrão de 30 dias, configurável;
  - itens ligados vão juntos, e restaurar devolve tudo;
  - a auditoria registra quem apagou e quando.
- **[existe]** "Cancelar show" continua separado da lixeira: show cancelado conta no histórico; a lixeira é para o que foi lançado errado.

### 2.2 Sem exemplos, com o seu nome
- **[novo]** O banco de produção nasce vazio (comando pronto). O banco de teste continua com dados fictícios.
- **[ajustar]** Saem os textos "(exemplo)" do código: riders, room list e o "Christian André" fixo em "Nome para documentos". O que não estiver configurado aparece como "a preencher".
- **[novo]** O nome é abreviado conforme o espaço:
  - Painel: "Olá, Christian";
  - menu: "Christian R. André";
  - documentos: "Christian Ricardo André".

### 2.3 Data de início do controle
- **[novo]** "O controle financeiro começa em [data]", separado para PJ e PF. Vazio = desde sempre, para quem quiser lançar o passado.
- **[novo]** Saldo de abertura de cada conta nessa data.
- **[ajustar]** Shows anteriores à data viram histórico: ficam na agenda e no CRM, sem financeiro.
- **[novo]** **Parcelas de shows vendidos antes da data: um check por parcela** ("Recebi parcela 1 ☑ · parcela 2 ☑ · parcela 3 ☐"). Decidido em 03/12/2026.
  - **Marcada como recebida:** fica registrada no show ("Parcela 1 recebida, antes do controle"), conta no faturamento e no histórico do show, mas **não entra no caixa nem no saldo**. O dinheiro dela já está, ou já esteve, no saldo de abertura.
  - **Desmarcada:** vira "a receber" normal, no fluxo de caixa, no Painel e na quarta da agência.
  - **Comissão:** acompanha a parcela. Se a parcela foi recebida antes, a comissão dela também já foi descontada e não aparece mais.
  - **Onde marcar:** no assistente da data de início (lista de todos os shows com parcelas, para marcar de uma vez) e, depois, na tela de cada show.
  - **Sinal:** o "sinal" da exportação do System One vira a parcela 1. Se a planilha disser que foi pago, ela já vem marcada.
- **[novo]** Fatura de cartão em aberto antes da data entra como um lançamento único, "Fatura anterior ao controle".

---

## Parte 3. Financeiro

### 3.1 Lançar rápido
- **[ajustar]** "Novo lançamento" ganha atalhos: Receita · Despesa · Compra no cartão · Transferência · **Foto do comprovante**.
- **[novo]** Receitas sem show, com novas categorias: Distribuição musical, Venda de equipamento, Publicidade e parcerias, Licenciamento.
- **[sugestão]** Duplicar lançamento, e editar em lote (vários de uma vez: categoria, centro de custo, status).

### 3.2 Categorias fáceis
- **[novo]** A categoria é sugerida pela descrição ("gasolina ipiranga" → Combustível), com base no seu histórico e em palavras parecidas.
- **[novo]** "+ Criar 'Pedágio'" direto no campo, sem sair da tela.
- **[ajustar]** A tela de categorias ganha:
  - **juntar duplicadas** (os lançamentos acompanham);
  - **arquivar**.
- **[novo]** Categorias iniciais enxutas para viagem: Combustível, Pedágio, Alimentação, Hospedagem, Manutenção do veículo, Estacionamento, Equipamento, Transporte por aplicativo.
- **[sugestão]** **Regras automáticas**, como no QuickBooks e no Xero: "tudo que vier escrito IPIRANGA → Combustível". Você confirma a regra uma vez e nunca mais pensa nela.

### 3.3 Centro de custo e rateio
- **[novo]** Cada show é um centro de custo automático. Você cria outros: Carro, Estúdio, "Turnê Sul jan/27", "Lançamento do single".
- **[novo]** O sistema **sugere** pela data e pelo histórico; **você confirma**.
- **[novo]** Rateio entre vários centros de custo:
  - padrão: igual entre eles;
  - opções: pelo cachê, ou manual (valor ou %);
  - os centavos que sobram vão para o primeiro centro;
  - nos shows de uma mesma dobra ou do mesmo fim de semana, já vem sugerido.
- **[novo]** Na tela do show, o bloco **"Gastos do show"** lista cada gasto, de onde saiu e a parte do rateio. A margem do show já usa esses valores.

### 3.4 Cartão de crédito PJ (o caminho principal)
- **[existe]** A compra cai na fatura certa pelo dia de fechamento, e só sai do caixa quando a fatura é paga.
- **[novo]** **Fatura atual somando ao vivo:**
  - a sincronização do banco traz as compras, e a fatura em aberto vai somando;
  - aparecem "usado do limite" e "quanto desta fatura é de shows e quanto é geral";
  - aviso quando passar de X% do limite.
- **[novo]** Parcelado: cada parcela vai para a fatura do mês dela; para a margem do show, conta o total.
- **[novo]** Débito: no cadastro do cartão, "tem débito, da conta X". O gasto no débito sai na hora, da conta.

### 3.5 Foto do comprovante
- **[novo]** Foto pelo celular, funciona sem internet: guarda e envia depois.
- **[novo]** Leitura do cupom:
  - valor, data e estabelecimento;
  - forma de pagamento: final do cartão → cartão cadastrado; Pix ou débito → conta;
  - **itens separados por categoria**: gasolina, lanche, óleo.
- **[novo]** Centro de custo sugerido: o show do dia ou a viagem.
- **[novo]** Notificação "Cupom de R$ 287,40 lido. Confirmar?". O cupom fica na lista **"Para confirmar"** do Painel, e nada entra sem o seu ok.
- **[novo]** Um usuário de Produção pode enviar comprovantes sem ver o Financeiro.
- **[novo]** Limite mensal de leituras, como no Assistente.
- **Decidido (03/12/2026): leitura por IA, gastando o mínimo de tokens.**
  - **Modelo:** Claude Haiku 5.5, o mais barato (US$ 0,10 por milhão de tokens de entrada e US$ 0,50 de saída), com raciocínio no mínimo (effort `low`).
  - **Foto reduzida no celular antes de enviar:** lado maior de cerca de 1.000 px, JPEG comprimido, cupom em tons de cinza. Fica em torno de 1.000 a 1.500 tokens por foto.
  - **Pedido curto e resposta em JSON enxuto:** valor, data, estabelecimento, forma de pagamento, final do cartão e itens (descrição curta, valor, código da categoria). A lista de categorias vai como códigos curtos, sem descrições.
  - **Teto de resposta:** cerca de 400 tokens.
  - **Custo estimado:** menos de R$ 0,01 por cupom.
  - **Sem gastar à toa:**
    - foto repetida (mesma imagem) não é enviada de novo;
    - se a leitura vier incompleta, o sistema **não** tenta outro modelo mais caro sozinho: você completa o campo, ou toca em "Ler de novo";
    - a categoria aprendida pelo histórico (ex.: "IPIRANGA" → Combustível) é aplicada **sem IA**; a IA só lê o que está escrito.
  - **Limite mensal de leituras** configurável, como no Assistente.

### 3.6 Sem duplicidade (inteligente, sem ficar perguntando)
Regra de junção, da mais forte para a mais fraca:
1. **Mesmo código da transação no banco:** nunca entra duas vezes. **[existe em parte]**
2. **O que já estava previsto vira pago, sem criar outro.** O Pix de cachê que chega no banco quita a parcela prevista, e não vira uma receita nova. **[ajustar]**
3. **Foto, fatura e extrato juntam sozinhos** quando há **um único** candidato com:
   - mesmo valor;
   - mesmo cartão ou conta;
   - data com até 3 dias de diferença;
   - estabelecimento parecido.

   O lançamento final fica com a foto e com a categoria que você confirmou. **[novo]**
4. **Pergunta só quando há dúvida de verdade:** dois candidatos possíveis, ou valor diferente (ex.: gorjeta). Vai para a tela de Conciliação, que já existe. **[ajustar]**
5. **Desfazer junção:** um toque, se o sistema juntar errado. **[novo]**

### 3.7 Reembolso e adiantamento
- **[novo]** "Pago por: João Gabriel (reembolsar)" gera um "A reembolsar" para a pessoa, e você dá baixa com o Pix.
- **[novo]** Adiantamento de viagem: você entrega R$ 500, os gastos vão sendo abatidos e o sistema mostra o saldo a devolver ou a completar.

### 3.8 Explorar gastos
- **[novo]** Filtros:
  - período;
  - categoria;
  - centro de custo;
  - show;
  - cartão ou conta;
  - forma de pagamento;
  - pessoa;
  - etiqueta.

  O resultado mostra o total, o gráfico por categoria e a lista.
- **[novo]** Salvar filtros ("Combustível 2027") e exportar em PDF ou planilha.

---

## Parte 4. Relatórios

### 4.1 Gerador de relatórios (PDF e planilha)
- **[ajustar]** Hoje já existe a exportação para o contador e da carteira. Passa a existir um **gerador**:
  1. escolher o tipo;
  2. escolher o período e os filtros;
  3. ver a prévia;
  4. gerar o **PDF** (com o layout padrão) ou a **planilha**.
- **[novo]** Tipos financeiros (exigem Relatórios financeiros):
  - **Extrato real:** entrou, saiu e para onde foi, por conta e por categoria;
  - **Balanço do período:** receitas, despesas, resultado e saldo inicial e final;
  - **Gastos por categoria e por centro de custo**;
  - **DRE**.
- **[novo]** Tipos comerciais (Relatórios comerciais; o vendedor vê só a carteira dele):
  - vendas por período;
  - funil e conversão;
  - shows por cidade e por contratante;
  - comissões.
- **[novo]** Layout padrão de PDF:
  - capa com a marca, o período e o filtro aplicado;
  - números principais em destaque;
  - gráficos validados (os mesmos do sistema);
  - tabelas;
  - rodapé com a data de geração e quem gerou.

  Depois, você envia o seu modelo e eu adapto.
- **[sugestão]** Modelos de relatório salvos, e envio automático no dia 1 de cada mês, por e-mail.

### 4.2 DRE para investidor
- **[ajustar]** A DRE, que já existe, ganha a **versão de apresentação**:
  - Receita bruta (cachês, distribuição, outras)
  - (−) Impostos sobre a receita
  - = Receita líquida
  - (−) Custos dos shows (equipe, viagem, produção)
  - = **Margem bruta**
  - (−) Despesas operacionais (administrativo, marketing, veículos)
  - = **Resultado operacional (EBITDA)**
  - (−) Pró-labore
  - = **Resultado do período**
- **[novo]** Comparativo de 12 meses lado a lado, e "este ano × ano passado".
- **[novo]** Exportar em planilha **com fórmulas** (não só números colados), para o investidor ou o contador mexer, e em PDF com o layout padrão.
- **Aviso no rodapé:** "DRE gerencial; não substitui a contabilidade."

### 4.3 Relatório semanal (mini PDF)
- **[existe]** O Painel já tem um "Resumo da semana": entradas e saídas por caixa, shows, contas e a quarta da agência. É só texto na tela.
- **[novo]** **Relatórios → Semanal:** escolhe a semana (segunda a domingo; a padrão é a passada) e baixa o **PDF de 1 página**. O mesmo PDF sai do botão "Baixar PDF" no resumo do Painel.
- **[novo]** Conteúdo:
  - **Números da semana:** valor total das datas, comissão da agência, despesas e resultado;
  - **Por show:** total, ajuda de custo, cachê artístico, comissão, despesas (com rateio) e resultado;
  - **Despesas por categoria:** as 5 maiores, mais "Outras";
  - **Comparação com a semana anterior** (↑ ou ↓ em %);
  - **Próxima semana:** shows, contas a pagar e o repasse esperado na quarta.
- **[novo]** **Despesas de cada show em dois grupos:**
  - **Viagem:** combustível, alimentação, hospedagem, pedágio. É o que a ajuda de custo deveria cobrir, e o relatório mostra "ajuda R$ 1.800 × viagem R$ 1.310 = sobrou R$ 490".
  - **Equipe adicional:** dançarina, filmmaker extra, iluminador. São decisões suas, além da ajuda. Aparece cada pessoa e o valor.
- **[novo]** Mesmas permissões dos relatórios financeiros. Quem não tem Financeiro não vê valores.
- **[sugestão]** Envio automático toda segunda às 8 h: notificação no celular com o link do PDF.
- Esboço da página:
```
 DJ Boss · Semana 06/01 – 12/01/2027                    [marca]
 ┌───────────┬───────────┬───────────┬───────────┐
 │ Total     │ Agência   │ Despesas  │ Resultado │
 │ R$ 27.000 │ R$ 4.320  │ R$ 4.350  │ R$ 18.330 │
 └───────────┴───────────┴───────────┴───────────┘
 Shows        Total   Ajuda  Cachê  Agência  Despesas  Resultado
 10/01 Maringá 9.000  1.800  7.200   1.440     1.710     5.850
   ajuda 1.800 × viagem 1.310 = sobrou 490 · equipe adicional: iluminador 400
 11/01 Londr.  9.000  1.800  7.200   1.440     1.420     6.140
 12/01 Curit.  9.000  1.800  7.200   1.440     1.220     6.340
 Despesas: Combustível ███████ 1.620 · Hospedagem ████ 980 · ...
 × semana anterior: resultado ↑ 12%    Próxima semana: 2 shows · quarta R$ 15.120
```

---

## Parte 5. Agenda e Produção

### 5.0 Cachê × ajuda de custo (regra da agência)
- **Hoje, o que está errado:** o show tem um valor só, e a comissão de 20% incide sobre o total. Num show de R$ 9.000, com R$ 1.800 de ajuda de custo, o sistema calcula R$ 1.800 de comissão; o certo é **R$ 1.440** (20% de R$ 7.200).
- **[novo]** O show passa a ter três números:
  - **Valor total da data:** R$ 9.000;
  - **Ajuda de custo:** R$ 1.800 (gasolina, alimentação e, às vezes, hospedagem);
  - **Cachê artístico:** R$ 7.200, calculado como total − ajuda.
- **[ajustar]** A comissão da agência incide **só sobre o cachê artístico**: 20% × 7.200 = 1.440.
- **[ajustar]** Repasse esperado da agência: 7.200 − 1.440 + 1.800 = **R$ 7.560** (a ajuda volta inteira, sem comissão). Confirmado em 03/12/2026.
- **[novo]** Comissão da agência: **20% por padrão**, editável em cada show (10, 20, 30...).
- **[novo]** No financeiro, a ajuda de custo entra como receita na categoria "Ajuda de custo", ligada ao show. A tela do show mostra **"Ajuda recebida × gasto real"**: sobrou R$ 230 ou faltou R$ 140.
- **[ajustar]** Importação do System One: nova coluna "Ajuda de custo". O sistema reconhece o cabeçalho sozinho, e você confirma na tela de colunas. Se a planilha trouxer o total e o cachê em vez da ajuda, ele calcula a diferença.
- **[ajustar]** O simulador e o "Novo show" pedem o total e a ajuda de custo. O simulador já soma combustível, alimentação e hospedagem e sugere o valor da ajuda.
- **[ajustar]** Shows já cadastrados ficam como estão (ajuda = 0) até você corrigir. A migração não altera valores antigos.
- **[existe]** Editar o show ("Corrigir dados"). **[novo]** Lixeira e duplicar o show (mesma casa, outra data).
- **[ajustar]** Produção separada por mês: filtro Todos · Dezembro · Janeiro...; em Todos, cada coluna agrupa os cartões com um título por mês.
- **[ajustar]** Barra "pronto para o show" de 0 a 100% (campos obrigatórios + checklist), com "faltam N" e "100% · Pronto"; também no topo da ficha.
- **[ajustar]** Room list:
  - tipo de quarto mais "outro", com **número de vagas definido por você**;
  - vagas preenchidas escolhendo pessoas cadastradas;
  - quartos ilimitados.
- **[novo]** **Equipe adicional com valor, de dois jeitos que dão no mesmo lugar:**
  1. **Pela tela do show:** em "Equipe do show", toque em "+ Adicionar", escolha a pessoa (ex.: Iluminador · Fulano) e informe o **valor combinado**. O sistema **cria sozinho** a despesa prevista:
     - categoria "Equipe do show", subcategoria igual à função;
     - centro de custo: o show;
     - pagamento por Pix, com o Pix da pessoa já preenchido.

     Ao pagar, você só dá baixa.
  2. **Pelo financeiro:** uma despesa com categoria "Equipe do show" e o show como centro de custo **aparece na equipe do show e no relatório**, sem passo extra. Se a pessoa estiver cadastrada, o sistema liga a despesa a ela.
- **[novo]** As subcategorias de "Equipe do show" saem das **funções cadastradas em Pessoas** (Dançarina, Filmmaker, Iluminador...). Criar uma função nova já cria a subcategoria.
- **[novo]** Valor padrão por função, opcional (ex.: Iluminador R$ 400), sugerido ao adicionar e editável por show.
- **[ajustar]** Flight list e equipe do show escolhem pessoas cadastradas. Nome, CPF e nascimento vão sozinhos para o PDF e o .docx.
- **[sugestão]** **Roteiro do dia (day sheet):** uma página por show com horários, endereço, hotel, voo, contato do contratante e quem vai. Vai por link ou PDF no WhatsApp para a equipe **sem login**. É o recurso central de apps de turnê, como Master Tour e Gigwell.
- **[sugestão]** **Agenda no celular:** link de calendário (iCal) para o Google Agenda ou o iPhone, só com shows confirmados, sem valores.
- **[sugestão]** **Acerto pós-show (settlement):** cachê combinado, extras, descontos e o que o contratante reembolsa, fechado no dia seguinte.

---

## Parte 6. CRM (para quem mexe pouco, só o que dá retorno)
- **[sugestão]** **Próxima atividade em cada negociação** (Pipedrive): sem próximo passo marcado, a negociação fica destacada.
- **[sugestão]** **Mensagens de WhatsApp prontas** (RD Station CRM, Agendor): proposta, cobrança do sinal, confirmação, pós-show. Um toque abre o WhatsApp com o texto preenchido.
- **[sugestão]** **Link público de datas livres:** o contratante vê o que está livre e pede uma data, que entra como lead.
- **[sugestão]** **Previsão ponderada:** valor × chance de cada etapa.
- **[sugestão]** **Linha do tempo do cliente** (HubSpot): shows, negociações, mensagens e pagamentos em um lugar só.
- **[novo]** Relatórios comerciais em PDF (Parte 4).

---

## Parte 7. Outras sugestões (benchmark)
| De onde | Ideia | Por que serve aqui |
|---|---|---|
| Organizze, Mobills | Alerta de orçamento por categoria ("Combustível passou de 80% do mês") | O orçamento já existe; falta o aviso |
| Conta Azul, Omie | Recibo em PDF do cachê recebido; no futuro, emissão de NFS-e | O contratante pede recibo ou nota |
| Expensify | Diária da equipe (valor fixo por dia de viagem) | Simplifica a alimentação da equipe |
| Google, Slack | Busca global no topo | Achar show, cliente ou lançamento de qualquer tela |
| Notion | Atalhos de teclado (N = novo lançamento) | Agilidade no computador |
| Painéis do Painel do dia | Avisos de "a configurar" com o link direto | Guia o primeiro uso sem manual |

---

## Proposta de execução: uma fase em 3 blocos (como a Fase 8)
- **Bloco A, Base e dados limpos:** Partes 1 e 2, 3.1 a 3.4, 3.8, **5.0 (cachê × ajuda de custo, porque corrige a comissão)** e o ajuste da room list e da flight list.
- **Bloco B, Automação financeira:** 3.5 a 3.7 (foto, antiduplicidade, reembolso) e a Parte 4 (gerador de relatórios, DRE e relatório semanal).
- **Bloco C, Extras aprovados:** CRM e as sugestões que você marcar.

Cada bloco termina com testes, um resumo e a sua aprovação.

## Decisões pendentes (suas)
1. ~~Foto do comprovante por IA~~ **Respondida:** sim, com o modelo mais barato e o mínimo de tokens (3.5).
2. ~~Parcelas antigas~~ **Respondida:** um check "recebi" por parcela; as recebidas ficam fora do caixa (2.3).
3. ~~Rateio~~ **Respondida:** igual por padrão, sempre sugerido e editável (3.3).
4. ~~Sessão~~ **Respondida:** até 2 h para os outros, até 8 h para o administrador (1.5).
5. **Sugestões:** quais itens marcados como [sugestão] entram?
6. ~~Ajuda de custo~~ **Respondida:** repasse de 7.560 confirmado; comissão de 20% por padrão, editável por show (5.0).
