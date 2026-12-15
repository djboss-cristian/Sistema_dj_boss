# Logística: Passagens e Hospedagem (design)

Data: 2026-12-07 · Situação: **aprovado pelo dono em 07/12/2026** · Implementação: bloco próprio, **depois** da publicação do sistema (Supabase de produção + Vercel) e dos Blocos B e C.

## 1. Intenção (o porquê)

Quem paga avião e hotel dos shows é o **contratante**. Quem procura é a **equipe de produção** do escritório. Hoje a busca é feita fora do sistema, sem memória de preço e sem ninguém lembrando que a passagem ainda não foi comprada.

O dono quer que o DJ Boss:

1. **lembre sempre** que um show fechado ainda está sem passagem ou hotel;
2. **encontre as opções mais baratas, com o melhor custo-benefício**, entre todas as companhias (LATAM, GOL, Azul) e agências;
3. **avise** quando aparecer uma boa oportunidade de preço;
4. **gere o link** para o contratante pagar.

Objetivo final: **economizar o máximo possível para o contratante.**

Exemplo do dono: fechou uma data em Mato Grosso no Carnaval e ainda não comprou o aéreo. A partir daí, o sistema lembra que está pendente, acompanha o preço e avisa quando estiver bom. Em "Buscar passagens", o roteiro já vem montado, a equipe confirma e as melhores opções aparecem. Se no dia seguinte o show é em Mato Grosso do Sul, ele não volta para casa: vai direto de um show ao outro.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- Pendência de passagem e de hospedagem por show, com lembretes até ser resolvida.
- Busca dentro do sistema já preenchida a partir do show (roteiro, datas, passageiros), que a equipe sempre confirma e pode mudar antes de rodar.
- Roteiros encadeados entre shows (A → B → casa), com cada trecho configurável.
- Opções ordenadas por custo-benefício, com histórico de preço ("barato / normal / caro agora").
- Acompanhamento automático do preço e alertas de oportunidade.
- Mensagem pronta para o contratante, com o link de compra.
- Depois da compra: voo e localizador na flight list, hotel na seção de hospedagem da ficha, e o registro de quanto se economizou.

**Não-objetivos**
- **Comprar dentro do sistema.** O pagamento é sempre externo, feito pelo contratante no site da companhia, da agência ou do hotel.
- Dinheiro passando pelo escritório, ou cobrança do contratante pelo sistema.
- Guardar cartão ou dados de pagamento. Os dados pessoais de quem viaja **não ganham tabela nova**: vêm do cadastro de pessoas que já existe (`pessoa`).
- Enviar a mensagem ao contratante automaticamente. A equipe copia ou compartilha.
- Custo fixo: o padrão é **custo zero** (plano grátis do fornecedor de dados).

**Anti-objetivos** (o que seria fracasso mesmo funcionando)
- **Quebrar o site** quando o fornecedor cai, a chave falta ou a cota do mês acaba. Nesses casos a área tem de continuar abrindo, e o resto do sistema não pode ser afetado.
- Encher o celular de avisos: lembrete demais vira ruído.
- Indicar como "melhor" um voo que chega tarde para o show, ou que sai antes do fim dele.
- Fazer o dono pagar sem perceber: a troca para plano pago é sempre uma escolha dele.
- Pôr na passagem alguém sem cadastro completo, ou com o nome errado.

## 3. Restrições

- Regras do dono:
  - nenhuma chave no código (a chave do fornecedor vai em variável de ambiente);
  - só dados de exemplo em desenvolvimento e testes;
  - toda compra real com confirmação explícita;
  - nunca pedir senha ou código ao dono.
- Pilha atual: monorepo npm, Next.js 16 (`apps/web`), Drizzle + Postgres/Supabase com RLS, Vitest, pt-BR.
- Rotinas agendadas no padrão de `apps/web/src/app/api/avisos/enviar/route.ts`: `CRON_SECRET`, limite de execução, envio pelo sistema de avisos existente, que respeita preferências e silêncio. No Vercel, usar Vercel Schedules.
- Cota grátis da SerpApi: **250 buscas por mês** e 50 por hora. O dono estima volume baixo.

## 4. Abordagens consideradas

Pesquisa feita em 07/12/2026:

| Fornecedor | Situação |
|---|---|
| Amadeus Self-Service | Desligado em 17/07/2026; só o contrato Enterprise continua. |
| Kiwi/Tequila | Só por convite desde 2024. |
| Skyscanner para parceiros | Exige empresa com mais de 100 mil visitas por mês. Inviável. |
| Booking.com Demand API / Expedia Rapid | Exigem contrato comercial de parceiro afiliado. Inviável. |
| Duffel | Busca grátis e compra pela API (US$ 3 + 1% por pedido). Tem LATAM e GOL; **Azul não confirmada**. |
| Hotelbeds / LiteAPI | Chave de teste grátis; compra pela API. |
| SerpApi (Google Voos / Google Hotéis) | **Todas as companhias e agências**, histórico de preço da rota, links de compra. Plano grátis de 250 buscas por mês. Não tem acordo com o Google: o processo do Google contra a SerpApi foi rejeitado duas vezes em 2026, mas sem julgamento do mérito. |
| Travelpayouts (Aviasales) | Grátis, mas os preços vêm de buscas antigas (até 7 dias) e são fracos para rotas do interior. |

Primeira rodada, com custo:
- **A)** Radar pelo Google Voos + link direto.
- **B)** Tudo pela Duffel. Descartada porque deixa a Azul de fora e perde a melhor passagem.
- **C)** Híbrido de A com compra pela Duffel. Mais caro e mais complexo.

O dono decidiu: **nenhum custo.** Rodada sem custo:
1. **Plano grátis da SerpApi + uso econômico das buscas + histórico próprio + link pronto do Google Voos quando a cota acabar.** ← **escolhida pelo dono**
2. Leitor próprio do Google Voos (biblioteca aberta). Quebra quando o Google muda a página e vai contra os termos do Google. Descartada.
3. Travelpayouts. Dados velhos e fracos para o interior. Descartada.

Pedido do dono sobre a escolhida: quando a demanda passar da cota, aparece **uma caixinha opcional** perguntando se ele quer assinar um plano com mais buscas. "Não" fecha a caixinha. "Sim" abre a página de planos. Nada quebra.

## 5. Design

### 5.1 Quem usa, quem vê, quem é avisado
- Área nova **Logística → Passagens e Hospedagem**. Ela também aparece dentro da ficha do show.
- Permissão: módulo `producao` (ver para consultar; editar para buscar, escolher e registrar compra).
- **Visibilidade:** a mesma da ficha de produção. O administrador vê tudo; quem é de Produção vê os shows em que está escalado. *Escolha minha*, para não abrir uma exceção à regra atual.
- **Quem recebe os alertas:** quem pode ver aquela pendência e tem `producao: editar`, além dos administradores. *Escolha minha.* Cada pessoa ainda pode desligar o tipo de aviso em Minhas configurações.

### 5.2 Pendência de viagem
Cada show pode ter até duas pendências: **aéreo** e **hospedagem**.

- **Quando nasce:**
  - quando o show fica confirmado (status `verde`);
  - aéreo: quando a ficha do show tem `transporte.tipo = 'aereo'`. Se o transporte for marcado depois, nasce nesse momento.
  - hospedagem: quando a cidade do show (cidade + UF) é diferente da **cidade-base**, que é uma configuração nova (`viagens.cidade_base`). A comparação é por cidade + UF sem acento e em minúsculas. Cidades vizinhas não têm regra especial: a equipe marca "não precisa". *Escolha minha.*
- **Situações:**
  - `aberta` → `link_enviado` → `comprada`;
  - ou `dispensada` (não precisa);
  - ou `cancelada` (automática, quando o show é cancelado ou sai de `verde`).
- **Unicidade:** uma pendência ativa por show e tipo. Se o show volta a `verde`, a **mesma** pendência é reaberta, com histórico e opção escolhida. *Escolha minha.*
- **Guarda:**
  - o roteiro e os passageiros confirmados;
  - a opção escolhida por trecho;
  - o link enviado;
  - o valor pago e o localizador;
  - a economia.
- **Onde aparece:**
  - no painel ("Viagens pendentes": show, data, dias que faltam, melhor preço atual e se está barato, normal ou caro);
  - na ficha do show;
  - na lista da área.

### 5.3 Roteiro configurável (decisão do dono)
**Padrão:**
- saída da **origem padrão** e volta para ela;
- para o dono, a origem padrão é **Navegantes (NVT)**, o aeroporto mais perto de onde ele mora.

**Origem padrão é preferência de cada usuário** (decisão do dono):
- fica em Minhas configurações;
- se o usuário não preencher, vale a do escritório (`viagens.origem_padrao`, com NVT no exemplo);
- aceita mais de um aeroporto.

**Montagem automática do roteiro:**
- se houver outro show com aéreo confirmado até *2 dias* depois (*escolha minha*), o sistema sugere ir **direto** de um show ao outro, em vez de voltar para casa;
- exemplos: Mato Grosso → Mato Grosso do Sul; São Paulo → Minas.

**Cada trecho é editável antes de buscar:**
- mudar origem, destino ou data;
- **desmarcar a volta**: por exemplo, quando ele fica para outro show ou alguém busca de carro;
- trocar o destino da volta para outra cidade que não Navegantes;
- marcar um trecho como "sem avião" (carro, van). Esse trecho não é buscado.

**Pendências quando os shows são encadeados:**
- o trecho A → B pertence à pendência de aéreo do **show B**, como ida dele;
- o show A fica sem volta e é dado como resolvido quanto à volta.

**Datas sugeridas** (*escolha minha*):
- ida um dia antes do show;
- volta no dia seguinte ao show;
- trecho encadeado no dia seguinte ao show A.

**Aeroporto de destino:**
- a primeira vez numa cidade, a equipe escolhe o aeroporto;
- o sistema lembra a escolha para as próximas (tabela cidade/UF → aeroporto). Exemplo: Sinop/MT → OPS.

**Hotel:**
- cidade e local do show;
- entrada e saída tiradas das datas dos trechos, ou da seção de hospedagem da ficha, se já preenchida;
- quartos conforme os passageiros.

### 5.4 Passageiros (decisão do dono)
**Padrão: só o artista.** A cada busca o sistema pergunta, e a equipe marca quem mais vai: filmmaker, dançarina, equipe completa etc.

**Só entra quem está no cadastro de pessoas** (`pessoa`) **com ficha completa:**
- o critério é o de `camposFaltando` em `packages/core/src/pessoas.ts`: nome completo, CPF, data de nascimento, e-mail, WhatsApp e endereço;
- não dá para incluir alguém "do nada".

**Quem não pode ser escolhido:**
- quem aparece com o cadastro incompleto fica marcado com o que falta e não pode ser escolhido;
- o sistema mostra o caminho para completar o cadastro antes. Quem não tem cadastro nenhum não aparece.

**Lista para escolher:**
- primeiro as pessoas escaladas no show, depois as outras do cadastro;
- o artista é a pessoa com a função de artista no cadastro. Se houver mais de uma, a equipe escolhe uma vez e o sistema lembra. *Escolha minha*, conforme as funções que existirem.

**Nome usado:** o **nome completo do cadastro**, nunca o nome artístico. Ele vale para a mensagem ao contratante e para a flight list.

**Documentos na mensagem ao contratante:**
- nome completo e data de nascimento vão sempre;
- o CPF vai só se a equipe marcar "incluir CPF". *Escolha minha*, para não espalhar documento quando o contratante não precisa.

**Número de passageiros:** vale para todos os trechos, salvo ajuste por trecho. Por exemplo, a dançarina volta para casa e o artista segue para o próximo show.

### 5.5 Fornecedor de dados (trocável)
- Interfaces pequenas no pacote novo `@djboss/viagens`: `FornecedorDeVoos.buscar(params)` e `FornecedorDeHoteis.buscar(params)`. Elas devolvem um formato próprio do sistema.
- **Implementação inicial:** SerpApi, chave em `SERPAPI_KEY`.
  - Para voos (`google_flights`): ida e volta (`type=1`) quando o roteiro é base → show → base; só ida (`type=2`) por trecho nos demais casos.
  - O histórico vem de `price_insights`.
  - O link de compra vem de `booking_options`: é uma busca extra, feita só ao escolher a opção.
  - Para hotéis: `google_hotels`.
- **Fallback:** se a chave faltar, a cota acabar ou o fornecedor falhar, a busca **não roda**. A área mostra "Abrir no Google Voos" (ou Google Hotéis) já preenchido, que é um link comum, sem custo. Pendências, histórico e registro de compra continuam funcionando.
- **Toda chamada ao fornecedor:**
  - roda no servidor;
  - tem tempo limite de 15 s;
  - tem erro tratado e nunca derruba a página;
  - é contada no uso do mês.
- **Cache:** o mesmo resultado fica guardado por 6 h. *Escolhas minhas.*

### 5.6 Custo-benefício (ranking)
É uma função pura e testável. Mostra três destaques: **Melhor custo-benefício**, **Mais barato** e **Mais rápido**. Depois vem a lista.

- **Corte de horário:**
  - usa `evento.inicio` e `evento.fim`;
  - a chegada tem de ser **6 h antes do início**, e a partida **4 h depois do fim**. As duas margens são configuráveis;
  - show que termina depois da meia-noite (`fim` < `inicio`) termina no dia seguinte.
  - **Sem horário no show:** não há corte, e as opções aparecem com o aviso "horário do show não informado".
  - O texto livre da passagem de som não é lido. *Escolhas minhas.*
  - Quem não passa no corte vai para o fim da lista, marcado "não encaixa no horário".
- **Pontuação:** preço total (peso maior), duração, escalas e madrugada. Os pesos ficam em constantes.
- **Hotel:** preço total da estadia, nota dos hóspedes e proximidade do local do show. Nota abaixo de 7,0 fica marcada.

### 5.7 Histórico de preço
- **Do Google:** a faixa típica e a série histórica da rota. Aparecem num gráfico pequeno e no selo "barato / normal / caro agora".
- **Próprio:** cada consulta grava o menor preço visto, com data e parâmetros. O histórico fica do sistema, mesmo que o fornecedor mude.

### 5.8 Acompanhamento automático (economizando buscas)
A rotina diária `/api/viagens/acompanhar` segue o mesmo padrão de `/api/avisos/enviar`.

- **Que pendências confere:** as `abertas` e as em `link_enviado`.
- **Frequência:**
  - show a mais de 60 dias: a cada 7 dias;
  - de 30 a 60 dias: a cada 3 dias;
  - a menos de 30 dias: diário.
- **Quanto gasta:** 1 busca por trecho (ou 1 de ida e volta no roteiro simples).
- **Teto:** a rotina usa até **60%** da cota; o resto fica para buscas manuais. Perto do teto, as conferências ficam mais espaçadas, com prioridade para os shows mais próximos.
- **Hotel:** acompanhado só quando faltam 45 dias ou menos. *Escolhas minhas.*

### 5.9 Alertas e lembretes
Saem pelo sistema de avisos que já existe: push, preferências, silêncio e "uma vez por dia" com chave única. Também aparecem no painel e na ficha. Tipos novos em `tipoDoAviso`:

1. **Viagem pendente:**
   - "Carnaval – Sinop: aéreo ainda não comprado (faltam 74 dias)."
   - Frequência: semanal quando faltam mais de 30 dias, a cada 2 dias entre 30 e 15, e diário com menos de 15. *Escolha minha.*
2. **Oportunidade de preço:**
   - "NVT → CGB para o Carnaval: R$ 1.180 por pessoa, abaixo do normal (R$ 1.400–1.900)."
   - Sai quando o preço entra na faixa barata, cai 10% ou mais em relação à última conferência, ou é o menor já visto.
3. **Preço mudou depois do link:** depois de 24 h em `link_enviado` sem compra, o sistema confere de novo e avisa se o preço subiu ou se a opção sumiu.
4. **Cota:** aviso quando o uso do mês passa de 80% e quando acaba.

### 5.10 Caixinha "mais buscas" (opcional)
- **Quando aparece:** quando a cota do mês acaba. Aparece uma janela pequena, **uma vez por mês**, para administradores:
  > As buscas grátis deste mês acabaram. Quer assinar um plano com mais buscas? (A partir de US$ 25/mês.)
  > [Não, obrigado]  [Ver planos]
- **"Não, obrigado"** fecha e não pergunta de novo no mês. A área segue no modo "Abrir no Google Voos" até a cota renovar.
- **"Ver planos"** abre a página de planos da SerpApi em nova aba. O sistema **não** assina nada: quem assina é o dono, no site do fornecedor.
- Se ele assinar, basta mudar `viagens.cota_mensal` na configuração.

### 5.11 Escolher e mandar para o contratante
1. Em cada trecho, a equipe clica em "Escolher" numa opção. O sistema busca as `booking_options` (1 busca) e mostra onde comprar, do mais barato para o mais caro.
2. A equipe escolhe onde comprar. O sistema monta a **mensagem para o contratante**, no estilo da `minutaHotel`:
   - show;
   - trechos com voos e horários;
   - passageiros (nome completo, data de nascimento e, se marcado, CPF);
   - preço visto e a data;
   - o aviso "o preço pode mudar até a compra";
   - o link de cada trecho.
3. Botões: **Copiar** e **Compartilhar** (share do celular, que inclui WhatsApp). A pendência passa para `link_enviado`.
4. Hotel: mesmo fluxo, com o link do hotel ou da agência mais barata.

### 5.12 Depois da compra
- A equipe clica em "Comprada" e informa o valor pago e o localizador de cada trecho.
- **Flight list:**
  - quem já tem linha com o mesmo nome completo (comparação sem acento e sem diferença de maiúsculas) recebe o `voo` e o `codigo` preenchidos, sem mexer nos outros campos;
  - quem não tem ganha uma linha nova;
  - campo que já tinha valor diferente **não é sobrescrito sem confirmação**: o sistema mostra uma prévia do antes e depois para a equipe confirmar. *Escolha minha.*
- **Deslocamento:** cada trecho vira um registro em `deslocamento` (tipo `aviao`) no show correspondente.
- **Hotel:** a seção de hospedagem (hotel, entrada, saída) segue a mesma regra de prévia quando já estiver preenchida.
- **Economia:** preço típico da rota (ou o primeiro preço visto) menos o valor pago. Aparece na pendência e num resumo da área ("economia para contratantes no ano").
- **Financeiro:** nada é lançado, porque quem paga é o contratante. *Escolha minha.*

### 5.13 Dados (novas tabelas, com RLS no padrão atual)
- `viagem_pendencia`:
  - `evento_id`, `tipo`, `situacao`;
  - `passageiros` (ids de `pessoa`);
  - `link_enviado_em`;
  - `valor_pago_centavos`, `economia_centavos`;
  - `proxima_conferencia`, `ultimo_preco_centavos`, `menor_preco_centavos`;
  - autoria e datas.
- `viagem_trecho`:
  - `pendencia_id`, `ordem`;
  - `origem` e `destino` (IATA), `data`;
  - `meio` (aviao | sem_aviao);
  - `passageiros` (ajuste por trecho, opcional);
  - `opcao_escolhida` (jsonb), `localizador`.
- `viagem_consulta`: histórico próprio, com trecho ou rota, datas, menor preço, faixa típica, origem (manual | automatica) e data.
- `aeroporto_da_cidade`: cidade + UF → aeroportos.
- `viagem_uso_mensal`: mês, buscas usadas e situação da caixinha.
- **Configuração:**
  - `viagens.cidade_base`, `viagens.origem_padrao`, `viagens.cota_mensal` (250);
  - `viagens.margem_chegada_horas` (6), `viagens.margem_saida_horas` (4);
  - `viagens.teto_automatico_pct` (60), `viagens.dias_para_encadear` (2).
- **Preferência por usuário:** origem padrão.

### 5.14 Testes
- O fornecedor é falso nos testes, com respostas de exemplo gravadas e sem chamada real.
- Funções puras testadas:
  - ranking e corte de horário (inclusive show depois da meia-noite e show sem horário);
  - montagem do roteiro e encadeamento;
  - frequências;
  - orçamento da cota;
  - regras de alerta;
  - mensagem;
  - preenchimento da flight list.
- Testes de tela e rota:
  - sem `SERPAPI_KEY` e com cota esgotada, a área abre e mostra o link do Google, e o resto do site segue normal;
  - a caixinha aparece uma vez por mês, e "Não" fecha;
  - pessoa com cadastro incompleto não pode ser escolhida.

## 6. O que fica para quem constrói
- O formato exato das telas, no padrão visual de Produção.
- A forma de montar o link "Abrir no Google Voos / Google Hotéis" já preenchido.
- O mapeamento das respostas da SerpApi para os tipos do sistema.
- Ajuste fino dos números marcados como *escolha minha*, desde que fiquem em constantes ou na configuração.
- Ordem das tarefas e migrações, no plano de implementação.
