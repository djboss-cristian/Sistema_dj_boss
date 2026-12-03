# DJ Boss: onde estamos (03/12/2026)

Resumo de tudo o que foi feito até a Fase 5 e do que ainda falta, antes de começar a Fase 6.
Os detalhes de cada fase estão nos arquivos `fase-N-resumo.md`.

## Situação geral

- **Fases 0 a 5 prontas e aprovadas.** Faltam as fases 6 (Importações), 7 (Relatórios), 8 (Assistente com IA) e a 9, que é para depois da v1.
- **389 testes automáticos passando.** A verificação de tipos e o build de produção também passam.
- Tudo roda no projeto de desenvolvimento **djboss-dev** (Supabase, São Paulo), só com dados de exemplo. **O sistema ainda não foi publicado** (Vercel) nem recebeu dados reais.
- Por combinação com o dono, as pendências são resolvidas **no fim**: as fases seguem e o dono manda o que falta de uma vez.

## O que já existe, por área

### Base e acesso (Fase 1)
- Login com e-mail, senha e código do app autenticador. Também há "Mostrar senha", "Salvar senha no aparelho" e "Esqueci minha senha".
- Permissões por módulo (nenhum, ver, editar) e quatro papéis: dono, financeiro, vendedor e produção.
  - Mudar uma permissão pede o código do app.
- Carteira por vendedor: cada vendedor vê só os próprios clientes. O administrador vê tudo e transfere clientes com motivo.
- Saída automática por inatividade e aviso de login feito em aparelho novo.
- Tema claro e escuro. O app pode ser instalado no celular (PWA).
- Segurança dos dados:
  - nada é apagado de verdade no financeiro;
  - toda mudança fica registrada (quem fez, quando e o quê);
  - o banco só é acessado pelo servidor.

### Financeiro (Fase 2 e ajustes de 03/12)
- Caixas **PJ e PF separados**, cada um com suas categorias, orçamento, metas e bancos. O Painel do dia mostra os dois lado a lado. Os saldos ficam ocultos até tocar em "Mostrar saldos".
- **Lançamentos:**
  - despesa, receita ou transferência;
  - despesas fixas, parceladas e uma vez por ano (balão);
  - "pendente de valor";
  - comprovantes.
- Funciona **sem internet** no celular: o lançamento é enviado quando a conexão volta, sem duplicar.
- **Cartões e faturas:** a compra é a despesa e o pagamento da fatura nunca conta como despesa.
- **Telas:**
  - visão geral;
  - fluxo de caixa;
  - orçamento com aviso;
  - DRE por período;
  - "Saúde do caixa" com recomendações;
  - metas com barra de progresso;
  - categorias e abas que você mesmo organiza.
- **Bancos:** importação de extrato OFX e conexões com Pluggy, Inter Empresas e Sicredi PJ. O código está pronto, mas faltam as chaves de acesso. Nada vira lançamento sem você confirmar.
- **Avisos de vencimento** no navegador. O aviso com o app fechado depende de chaves.

### Eventos e agenda (Fase 3)
- Agenda por mês, semana e dia, com filtros.
  - Cores: verde é confirmado, amarelo é reserva com prazo, cinza é cancelado.
- **Dobra** (dois shows no mesmo dia) aparece sem alerta. Só há alerta com choque de horário ou deslocamento impossível.
- Show confirmado lança sozinho o **cachê** e a **comissão** (20%, editável por show), na quarta do recebimento.
- **Recebimentos de quarta:**
  - o esperado é o cachê menos a comissão;
  - você registra o que caiu;
  - a diferença aparece em destaque.
- **Margem por show:**
  - desconta comissão, custos, imposto estimado e a parte do custo fixo do mês;
  - o marcador diz se vale a pena, se vale com ressalva ou se não vale.
- Quem vê o quê:
  - a produção não vê o cachê;
  - o vendedor vê só os shows que fechou.

### Produção (Fase 4)
- Uma **ficha por show** com as seções:
  - produção;
  - apresentação;
  - transporte (terrestre ou aéreo, com voos e motorista);
  - hospedagem (room list);
  - riders;
  - emergência;
  - observações.
- Contagem de pendências, checklist, anexos e botões de WhatsApp, Waze e site do hotel.
- **Minuta de hotel** pronta para copiar.
- **PDF do grupo**, sem nenhum valor, com o logo e um link que vale até 7 dias depois do show. Há também um **.docx interno** editável.
- Quadro de Produção com as colunas Sem ficha, Em edição e Pronta.

### CRM, simulador e contratos (Fase 5)
- **Clientes:**
  - ficha completa, com consulta de CNPJ e o percentual de cadastro completo;
  - contatos e etiquetas;
  - importação de planilha com prévia, que proíbe cliente repetido.
- **Funil** com seis etapas e **holds** (segurar data com validade).
  - Leads chegam pelo **formulário público** `/lead`.
- Cachês por casa e painel de conversão.
- **Simulador de show:**
  - custos da viagem e alimentação;
  - margem com o marcador;
  - rotas salvas;
  - **proposta em PDF** sem nenhum dado interno.
- Filtros salvos e **busca de dobra** (casas abertas no raio do show).
- **Fechar venda:**
  - cria o show e lança o cachê;
  - aceita pagamento **à vista ou parcelado** (cada parcela com a sua comissão);
  - gera o **contrato** pelo modelo .docx.
- **Pós-venda** com a próxima data sugerida, **Reativação** (clientes sem contato há 6+ meses) e **Parcerias** (3 datas por ano).

## O que falta construir (fases)

| Fase | O que entra |
|---|---|
| **6 Importações** | Importar do **System One** por arquivo, com prévia. **Open Finance** pelo agregador escolhido, com aviso de consentimento e a tela de autorização. Parte dos bancos já foi adiantada nos ajustes do Financeiro. **Trello** fica para depois. |
| **7 Relatórios** | Relatórios diários, semanais e mensais, painel de dívidas, simulador de consórcio, exportações (planilha e PDF), resumo semanal e lembrete mensal de revisar permissões. |
| **8 Assistente com IA** | Busca e filtros em linguagem natural ("shows em SP sem ficha pronta"). Ele confirma os critérios antes e respeita as permissões. |
| **9 Depois da v1** | WhatsApp e Instagram automáticos e integração bancária ampliada. |

Depois das fases: **publicação** (Vercel), limpeza dos dados de exemplo e entrada dos dados reais.

## O que depende do dono (para o fim)

Lista completa em `pendencias.md`.

**Dados e valores**
- Contador, internet, Starlink, operadora e pró-labore (itens 5 e 6).
- Média de shows por mês (2).
- Regime tributário e alíquota de imposto, com o contador (3).
- Faturamento real de 2026, depois de conferir notas e extratos (4).
- Reserva empresarial (7).
- Colaborador de R$ 2.500 e responsável financeiro (9).
- Categorias que podem ser pessoais (21).

**Arquivos e textos**
- Modelo de contrato .docx (10).
- Textos reais dos riders, room list e flight list (14).

**Contas e chaves**
- Escolher e contratar o agregador de Open Finance, comparando ao menos dois (8 e 15).
- Integração do Inter Empresas (16) e endereços do Sicredi (17).
- Confirmar que a Viacredi exporta OFX (18).
- Chaves das notificações com o app fechado e a rotina diária (19).
- Endereço do "Esqueci minha senha" no Supabase (20).

**Jurídico**
- Parecer sobre usar dados da agência (11). Até lá, nenhum contato real entra.

**Decisões**
- Regras padrão do pós-venda e das parcerias (22).
- Contrato só em .docx ou também em PDF (23).
- Alimentação "o contratante cobre" zera o custo ou só marca? (Fase 5, bloco C)

**Ajustes de segurança no Supabase (Fase 1)**
- Desligar o cadastro aberto ("Allow new users to sign up").
- Definir a validade da sessão.

**Infraestrutura**
- Trocar a porta do banco de 6543 para 5432 depois que a conexão for validada (Fase 3). O servidor de desenvolvimento já usa a 5432, sem mexer no `.env.local`.
