# Fase 5: CRM, contratos e simulador (plano)

Fase 4 aprovada pelo dono em 02/12/2026. Base: crm.md, simulador.md, seguranca.md (carteiras), fases.md, plano-fase-0.md (modelo de dados do CRM e do simulador) e design.md (funil em colunas no estilo Pipedrive).

A fase é grande. Proposta: entregar em **quatro blocos**, cada um com testes e conferência no navegador, parando para você validar antes do próximo. A aprovação da fase inteira fica para o fim do bloco D.

## Bloco A: Clientes e carteiras
1. **Ficha do cliente** (casa ou contratante). Só o nome é obrigatório; indicador "60% do cadastro".
   - Identificação: nome ou razão social, fantasia, pessoa física ou jurídica, CNPJ.
   - **Consulta de CNPJ** na BrasilAPI (dado público da Receita): preenche razão social, situação, endereço, atividade principal e data de abertura. Se a consulta falhar, o cadastro segue à mão.
   - Contatos: responsável, cargo, WhatsApp (botão `wa.me`, número 55 + DDD + número), e-mail, Instagram.
   - Local: endereço (botão Waze), cidade, UF, capacidade e dias de funcionamento.
   - Histórico: shows ligados ao cliente, com data e cachê (cachê só para quem tem Financeiro), e observações.
   - Documentos: contratos gerados e anexos.
2. **Etiquetas** editáveis com nome e cor, em grupos: tipo de evento, capacidade, região e grupo de rota, pagamento, origem, temperatura e estágio. Já vêm as da especificação; o usuário cria outras.
3. **Carteiras**:
   - vendedor vê só a própria carteira, inclusive na busca;
   - cliente repetido (mesmo CNPJ ou telefone) pertence a quem cadastrou primeiro; os outros veem só o nome;
   - administrador vê todas e **transfere** com motivo (registro na tabela de transferências, confirmação extra).
4. **Importação de planilha** (CSV ou XLSX): nome e telefone, com **prévia** antes de gravar. Cria o cliente como "cadastro incompleto" e pula duplicados por telefone ou CNPJ. Só com dados fictícios até o parecer jurídico (pendência 11).
5. **Contratante no show**: o show passa a escolher o cliente do CRM (o campo de texto livre continua para shows antigos) e a receita do cachê leva o contratante (pendência da Fase 3).

## Bloco B: Funil, holds e entrada de leads
1. **Funil em colunas** (lead, qualificado, proposta enviada, negociação, fechado, perdido), arrastando ou por botão. Cada mudança de etapa guarda a data. "Perdido" pede o motivo.
2. **Holds (opções de data)** com validade e alerta antes de vencer no Painel do dia. Hold não é show: não entra na agenda como confirmado.
3. **Lead parado** há X dias (X na Configuração) avisa o vendedor.
4. **Tabela de cachês** por casa e cidade: valores de shows anteriores, para consulta (só quem tem Financeiro ou o vendedor dono da carteira).
5. **Formulário público de lead** (link para a bio e o site): nome, cidade, data desejada, tipo de evento e WhatsApp. Cria o lead já estruturado. Proteção contra envio em massa (limite por IP e campo isca).
6. **Painel do CRM**: conversão por origem e tempo de resposta.

## Bloco C: Simulador e busca de dobras
1. **Simulador** (Análise interna só para quem tem Financeiro):
   - rota (origem, destino, segunda cidade se for dobra), distância, carro (km/l, preço do litro e data), pedágios salvos como rota reutilizável;
   - transporte aéreo ou ônibus por pessoa (com data da cotação), alimentação sempre como linha própria (marca se o contratante cobre);
   - aba Outros com custos avulsos, salváveis como modelo;
   - cachê, comissão (20% padrão) e imposto pela alíquota da Configuração;
   - rateio do custo fixo do mês ÷ shows previstos (verdes e amarelos) e margem, com o **marcador** (verde 60%+, amarelo 50 a 60%, vermelho abaixo de 50%, limites da Configuração). Reaproveita as regras de margem da Fase 3.
   - Hospedagem não aparece.
2. **Proposta externa** em PDF: cachê e o que está incluído. Sem custos, margem, comissão, rateio ou marcador.
3. **Filtros combinados e salvos** com nome: estado, cidade, dia de funcionamento, tempo sem show, etiqueta e estágio. Ex.: "Paraná, sem show há 6 meses".
4. **Busca de dobra**: a partir de um show fechado (cidade e data), lista casas dentro do raio em km, abertas no dia e sem show recente, ordenadas pela margem do simulador, com o marcador.

## Bloco D: Contrato, venda e pós-venda
1. **Modelo de contrato** .docx carregado pelo dono na Configuração (fora do código), com os campos `{contratante}`, `{data}`, `{cidade}`, `{valor}`, `{forma_de_pagamento}`, `{parcelas}`. Sem modelo, o sistema avisa e não gera contrato.
2. **Fechar venda**: a negociação vai para "fechado", cria o show (origem CRM), gera o contrato (versão e data, guardado no show e no cliente) e as **parcelas a receber**, que entram no repasse de quarta (decisão 2).
3. A ficha de produção já nasce a partir do show criado pelo CRM.
4. **Pós-venda**: lembrete depois do show, feedback registrado e sugestão de próxima data pelo intervalo que a casa costuma usar.
5. **Reativação**: filtro de contratantes e casas sem contato há 6 meses ou mais. Parcerias: três datas por ano, espaçadas de 2 a 3 meses, com lembrete.

## Quem vê o quê (controlado no servidor e reforçado por RLS)
| Quem | Clientes | Funil e holds | Cachês e simulador | Transferir carteira |
|---|---|---|---|---|
| Administrador | todos | todos | sim | sim |
| Vendedor | só a própria carteira (repetido de outro: só o nome) | só os seus | simulador sem a análise interna; cachês só da própria carteira | não |
| Financeiro | conforme a permissão de CRM | conforme a permissão | sim | não |
| Produção | não | não | não | não |

## Testes obrigatórios (TDD)
- Carteira isolada entre vendedores, inclusive na busca e nos filtros salvos.
- Cliente repetido por telefone ou CNPJ: fica com quem cadastrou primeiro; o outro vendedor vê só o nome.
- Telefone normalizado 55 + DDD + número; importação pula duplicados.
- Filtro "sem show há 6 meses".
- Margem e marcador do simulador nos três limites (60%, 50%), com centavos inteiros.
- Proposta externa nunca contém custo, margem, comissão, rateio ou marcador (no dado e no PDF).
- Fechar venda cria um show só e as parcelas sem duplicidade, mesmo com dois cliques.
- Sem modelo de contrato, não gera contrato.
- CRM desligado não quebra eventos, financeiro e produção.

## Decisões técnicas (minhas, dá para mudar)
- Pacotes novos `packages/crm` e `packages/simulador`, conversando com eventos e financeiro só por funções públicas.
- Consulta de CNPJ feita pelo servidor, com tempo limite e sem enviar outros dados.
- Contrato com docxtemplater sobre o modelo do dono, guardado no bucket privado.
- Leads do formulário público entram na carteira do dono (administrador), que distribui.
- Clientes já existentes (ficha mínima da Fase 1) ganham os campos novos sem perder nada.

## Decisões do dono (02/12/2026)
1. **Quatro blocos**, com validação no navegador ao fim de cada um. A aprovação da fase fica para o fim do bloco D.
2. **Parcelas no repasse**: as parcelas substituem a receita única do cachê. Cada uma entra no repasse da quarta seguinte ao seu vencimento, com a comissão proporcional. Venda à vista continua como hoje.
3. **Distância do simulador digitada à mão**; a rota fica salva com os pedágios para reaproveitar.
4. **Casa próxima = distância em km** a partir da cidade do show.
   - Minha proposta técnica, sem chave e sem custo: a cidade de cada casa ganha latitude e longitude uma vez só, pela base pública do OpenStreetMap (só o nome da cidade e a UF saem do sistema, nenhum dado de cliente), e a distância é calculada em linha reta.
   - O raio padrão fica na Configuração (sugestão: 300 km), e a busca permite mudar na hora.
   - Se a base não achar a cidade, a casa aparece como "sem localização" e dá para corrigir à mão.

## Fica para outras fases
- Entrada automática pelo WhatsApp e Instagram (fase posterior; na v1 é manual).
- Importação do System One e Open Finance (Fase 6).
- Relatórios por carteira (Fase 7).
