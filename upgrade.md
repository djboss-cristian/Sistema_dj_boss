# Upgrade — planejamento das 10 funções

Documento de planejamento para incorporar as 10 funções do Top 10 do benchmarking
([RELATORIO-BENCHMARKING-DJ-BOSS.md](RELATORIO-BENCHMARKING-DJ-BOSS.md)) ao DJ Boss Sistema.

- **Quando usar:** ao terminar o sistema (v1 completa, testes e typecheck verdes), como plano de evolução.
- **Regra de custo:** desenvolvimento não tem custo em dinheiro neste projeto. Só entram custos
  externos (APIs, provedores, mensalidades) e apenas com autorização do dono.
- **Regra de dados:** nenhuma função pode quebrar `fases.md` ("Decisões já tomadas") nem
  `pendencias.md`. Dados reais só com parecer jurídico.
- **Status:** ☐ a fazer · ◐ em andamento · ☑ feito · ⏸ depende de terceiro

> **Inventário de 16/12/2026 (código conferido):** 8 das 10 funções já existem no
> código. Restam apenas a agenda pública de datas livres (parcial), a baixa automática
> Pix/boleto (parcial) e a NFS-e (parcial). O restante está ☑.
>
> **Situação em 16/12/2026 (após execução):** a agenda pública de datas livres (#4) está completa: backend (`/datas/[token]`, `datasLivresPorToken`, `pedirData`) e página pública HTML para o contratante. Restam apenas a baixa automática Pix/boleto por ID (#5) e a NFS-e (#1b), ambas dependendo de contrato com terceiro e autorização do dono. Não foram implementadas porque exigem provedor, credenciais e decisão externa.

---

## 1. Visão geral

| # | Função | Onda | Custo externo | Depende de | Estado |
|---|--------|------|---------------|------------|--------|
| 10 | Duplicar lançamento / edição em lote | 1 | nenhum | — | ☑ |
| 7 | Regras automáticas de categorização | 1 | nenhum | histórico de lançamentos | ☑ |
| 8 | Link iCal de shows confirmados | 1 | nenhum | shows com status | ☑ |
| 2 | Painel admin de atividade e sessões | 1 | nenhum | auditoria (já existe) | ☑ |
| 1a | Recibo em PDF ao contratante | 2 | nenhum | shows e lançamentos | ☑ |
| 3 | Roteiro do dia sem login | 2 | nenhum | ficha de produção | ☑ |
| 4 | Agenda pública de datas livres | 2 | nenhum | agenda e eventos | ◐ backend e página pública prontos (`/datas/[token]`); pode ativar criando o link em CRM › Datas livres |
| 9 | Rota/geocodificação no simulador | 3 | nenhum (Nominatim/OpenStreetMap) | simulador | ☑ |
| 6 | Assistente IA de busca e filtros | 3 | tokens de IA (cotar; limite) | permissões | ☑ código (falta chave real) |
| 5 | Baixa automática Pix/boleto por ID | 4 | agregador bancário (cotar) | Open Finance, banco | ⏸ conciliação existe; falta cobrança com ID e webhook (depende de provedor/banco, só com autorização do dono) |
| 1b | NFS-e (emissão fiscal) | 4 | provedor (cotar) | provedor, município, contador | ⏸ recibo existe; falta emissão fiscal (depende de provedor, município e contador, só com autorização do dono) |

**Ondas:**
- **Onda 1** — ganhos rápidos, sem dependência externa.
- **Onda 2** — exposições para fora (contratante/equipe), sem custo externo.
- **Onda 3** — precisam de chave externa; código preparado antes da chave.
- **Onda 4** — dependem de contrato com terceiro; só com autorização expressa.

Cada onda termina com: testes do pacote afetado + `npm run typecheck` verdes,
resumo do que mudou e aprovação do dono antes de seguir.

---

## 2. Princípios que valem para todas as 10

1. **Regra de negócio fica no pacote**, não na tela. A web só chama server actions.
2. **Permissões no servidor:** toda função nova respeita os módulos de `seguranca.md`
   (nenhum / ver / editar) e a carteira do vendedor.
3. **Dinheiro nunca em float:** centavos inteiros ou decimal exato.
4. **Tudo auditável:** toda ação relevante registra quem fez, quando e o quê (histórico imutável).
5. **Nada some sem rastro:** exclusão por lixeira/cancelamento com motivo no financeiro.
6. **LGPD desde o desenho:** dados mínimos, mascaramento de CPF/RG/telefone, expiração de links públicos.
7. **Sem segredos no código:** chaves em `.env`, nunca em arquivo do projeto.
8. **Teste antes da tela:** cada função nasce com testes de regra (vitest) e, quando toca fluxo de usuário, teste e2e (playwright).
9. **Nada de funcionalidade nova sem propósito:** cada item tem problema, usuário e critério de aceite escrito.
10. **Offline-first onde fizer sentido:** lançamento no celular funciona sem internet e sincroniza depois.

---

## 3. Fichas das funções

### Onda 1

#### 10. Duplicar lançamento / edição em lote
- **Objetivo:** lançar vários registros parecidos rápido.
- **Como funciona:**
  - "Duplicar" no detalhe do lançamento abre o formulário pré-preenchido (data de hoje, valor zerado ou idêntico, a escolha).
  - Edição em lote: selecionar N lançamentos e mudar categoria, subcategoria, centro de custo ou status de uma vez.
  - **Antes de aplicar:** prévia com "N lançamentos serão alterados" e lista; confirmação obrigatória.
- **Onde mexe:** `packages/financeiro` (serviço de lote), `apps/web` (seleção na lista e na tela de explorar).
- **Regras:** em lote não se altera valor nem data de pagamento; lançamentos conciliados ou com fatura paga ficam bloqueados; cada alteração é auditada individualmente.
- **Testes:** lote com um item bloqueado recusa o lote inteiro com mensagem clara; auditoria gera uma entrada por item; duplicar não copia vínculos (movimento bancário, cupom, parcela).
- **Aceite:** o dono altera 10 lançamentos de categoria em menos de 1 minuto e vê cada um auditado.

#### 7. Regras automáticas de categorização
- **Objetivo:** não classificar à mão o que se repete.
- **Como funciona:**
  - Ao salvar um lançamento, se a descrição casa com uma regra, sugere a categoria (nunca aplica sozinho sem "confirma" na primeira vez).
  - Regra = trecho da descrição (ex.: "IPIRANGA") → categoria/subcategoria.
  - Regras aprendem do histórico e são editáveis em Configuração (lista com "usar", "editar", "desligar").
  - Sugestão sempre visível: "Sugerido pela regra IPIRANGA → Combustível".
- **Onde mexe:** `packages/financeiro` (regras e sugestão), `apps/web` (campo com sugestão; tela de regras em Configuração).
- **Regras:** respeita o escopo PJ/PF; histórico ignora lixeira e cancelados; regra desligada não sugere.
- **Testes:** regra aplica na criação; desligar para de sugerir; regra com escopo errado não vaza entre PJ/PF.
- **Aceite:** um novo gasto na mesma loja já vem com a categoria certa sugerida.

#### 8. Link iCal de shows confirmados
- **Objetivo:** agenda no celular sem abrir o app.
- **Como funciona:**
  - Configuração mostra um link secreto `.ics` (regenerável).
  - O link entrega só shows **verdes** (confirmados), sem valores, sem cliente, sem endereço completo.
  - Atualiza automaticamente; o dono cola no Google Agenda ou iPhone.
- **Onde mexe:** `apps/web/src/app/api` (rota pública por token), `packages/eventos` (consulta de confirmados).
- **Regras:** token longo, regenerável e revogável; nenhum dado financeiro; se o token vazar, regenerar invalida o antigo.
- **Testes:** só status verde aparece; cinza/amarelo não; token inválido dá 404; regenerar derruba o antigo.
- **Aceite:** assinar o link no celular mostra os shows confirmados atualizados.

#### 2. Painel admin de atividade e sessões
- **Objetivo:** ver o que a equipe está fazendo.
- **Como funciona:** só administrador. Duas abas:
  - **Atividade:** linha do tempo (entrou, criou, editou, apagou, exportou) com filtros por pessoa, área e período.
  - **Sessões:** aparelho, cidade aproximada e último uso por sessão, com botão **Desconectar**.
- **Onde mexe:** `apps/web` (tela nova), `packages/core` (consulta de auditoria e de sessões).
- **Regras:** dados já existentes na auditoria; nada novo é gravado; desconectar encerra a sessão no servidor.
- **Testes:** não-admin não acessa; desconectar invalida o cookie de aparelho daquela sessão; filtros por período e pessoa.
- **Aceite:** o dono vê recentemente quem fez o quê e derruba um aparelho perdido.

### Onda 2

#### 1a. Recibo em PDF ao contratante
- **Objetivo:** entregar comprovante do cachê recebido.
- **Como funciona:** na venda/show, "Gerar recibo" cria um PDF com cabeçalho da marca, contratante, evento, data, valor (extenso e numeral), forma de pagamento, número sequencial e data de emissão. Recibos ficam salvos no show com histórico.
- **Onde mexe:** `packages/relatorios` (gerador de PDF), `packages/financeiro`/`eventos` (vínculo), `apps/web` (botão e listagem).
- **Regras:** sem recibo para valor não recebido (ou com marca "previsto"); numeração sequencial sem furo; cancelar recibo gera estorno com motivo, não apaga.
- **Testes:** valor em centavos formatado BR; extenso correto; numeração sequencial e cancelamento; PDF não mostra comissão nem margem.
- **Aceite:** gerar e baixar o recibo de um show em 2 toques.

#### 3. Roteiro do dia (day sheet) sem login
- **Objetivo:** a equipe de campo recebe horários, endereço e contatos sem entrar no sistema.
- **Como funciona:** na ficha de produção, "Gerar roteiro" cria uma página por show (token secreto, com validade) e PDF. Conteúdo: horários, local com link do mapa, hotel/voo, contatos de produção/emergência e quem vai. Compartilhável por WhatsApp.
- **Onde mexe:** `packages/producao`, `apps/web/src/app/roteiro/[token]` (já existe a estrutura de rota).
- **Regras:** **nunca** cachê, comissão ou pagamento; dados mascarados quando possível; token expira e pode ser revogado; o grupo recebe link/PDF, nunca o arquivo editável.
- **Testes:** o roteiro não contém nenhum valor financeiro (teste explícito); token revogado/expirado dá 404; contatos aparecem conforme permissão de quem gerou.
- **Aceite:** equipe abre o roteiro no celular pelo link, sem login.

#### 4. Agenda pública de datas livres
- **Objetivo:** contratante vê datas livres e pede uma (vira lead).
- **Como funciona:** link público (token) com as datas livres dos próximos meses; ao pedir uma data, abre formulário mínimo (nome, WhatsApp, casa/cidade) que cria um lead no CRM com etiqueta "veio da agenda".
- **Onde mexe:** `apps/web/src/app/agenda/[token]` (já existe a rota), `packages/crm` (lead), `packages/eventos` (disponibilidade).
- **Regras:** datas verdes e amarelas não aparecem como livres; nenhum valor, cliente ou nome de show aparece; limite de pedidos por data para evitar spam; token revogável.
- **Testes:** data ocupada não aparece; data amarela não aparece; pedido cria lead com origem correta; token inválido dá 404; anti-spam por rate limit.
- **Aceite:** pedir uma data pelo link gera lead visível no funil.

### Onda 3

#### 9. Rota/geocodificação no simulador
- **Objetivo:** distância real em vez de digitada.
- **Como funciona:** ao digitar origem/destino, consulta a API de mapas e preenche distância e tempo, guardando em cache por rota. Sem chave ou sem internet, o campo manual continua funcionando (fallback obrigatório).
- **Onde mexe:** `packages/simulador` (cálculo de rota com cache), `apps/web` (campo).
- **Regras:** a chave fica só no servidor; o cálculo do marcador não muda (só a entrada de distância); cache por par de cidades evita gasto repetido.
- **Custo externo:** API de mapas — cotar (o cache reduz o consumo). Não contratar sem autorização.
- **Testes:** com rota em cache não chama a API; sem chave usa manual; distância real alimenta o mesmo cálculo de margem.
- **Aceite:** escolher cidade preenche a distância e o marcador continua igual.

#### 6. Assistente IA de busca e filtros
- **Objetivo:** achar dados em linguagem natural ("gastos de combustível em março").
- **Como funciona:** o dono escreve o pedido; o assistente devolve os critérios interpretados ("Categoria: Combustível · Período: março de 2027") **para confirmação** e só então executa a busca/filtro, mostrando o resultado.
- **Onde mexe:** `packages/assistente` (interpretação), `apps/web/src/app/(app)/assistente`.
- **Regras:** respeita permissões e carteira (vendedor só vê a própria); nunca escreve nem apaga dados, só consulta; nunca envia dado do dono para fora além do necessário; limite mensal de uso configurável; falha = mensagem clara, sem tentar modelo mais caro sozinho.
- **Custo externo:** tokens de IA (hipótese R$ 20–200/mês com limite). Só com `ANTHROPIC_API_KEY` e autorização.
- **Testes:** critérios sempre confirmados antes de executar; vendedor não obtém financeiro; sem chave a tela explica e não quebra.
- **Aceite:** um pedido em português leva ao mesmo resultado do filtro manual.

### Onda 4 (só com autorização do dono)

#### 5. Baixa automática Pix/boleto por ID
- **Objetivo:** receber a parcela e o sistema dar baixa sozinho.
- **Como funciona:** cobrança por parcela gera Pix/boleto com identificador; quando o banco informa o pagamento, o sistema concilia por ID e dá baixa na parcela certa (sugestão + confirmação até amadurecer).
- **Onde mexe:** `packages/financeiro` (parcelas, conciliação), integração bancária/agregador, `apps/web` (cobrança e conciliação).
- **Regras:** nunca armazenar senha do banco; tokens revogáveis; se o webhook falhar, a conciliação manual continua; nada é baixado sem evidência do banco.
- **Custo externo:** agregador bancário/banco — cotar. Depende de contrato e homologação.
- **Testes:** webhook duplicado não dá baixa duas vezes; ID desconhecido vai para conciliação; falha de rede não perde o movimento.
- **Aceite:** parcela paga no banco aparece recebida sem digitação.

#### 1b. NFS-e (emissão fiscal)
- **Objetivo:** emitir nota de serviço ao contratante.
- **Como funciona:** integração com um provedor de NFS-e; a nota é emitida a partir do show/venda, com histórico e PDF no show.
- **Onde mexe:** `packages/financeiro` (dados fiscais), provedor externo, `apps/web`.
- **Regras:** depende de provedor, município e contador; o sistema **não calcula imposto** na v1 (o imposto é lançamento informado pelo contador); certificado digital nunca no código.
- **Custo externo:** provedor/município — cotar (mensalidade + por nota).
- **Testes:** emissão com dados faltando recusa com mensagem; nota emitida fica no show; erro do provedor não gera duplicata.
- **Aceite:** nota emitida e guardada no show, com PDF.

---

## 4. Ordem de execução e gates

```
Sistema v1 pronto (testes + typecheck verdes)
  │
  ├─ Onda 1: 10 → 7 → 8 → 2            (sem custo, sem dependência)
  │     gate: testes + typecheck + aprovação do dono
  ├─ Onda 2: 1a → 3 → 4                (exposição externa)
  │     gate: testes + revisão de segurança dos links públicos + aprovação
  ├─ Onda 3: 9 → 6                    (chave externa necessária)
  │     gate: dono autoriza a chave/limite; testes sem chave também
  └─ Onda 4: 5 → 1b                   (contrato com terceiro)
        gate: provedor contratado e autorizado; fallback manual testado
```

**Ordem dentro da onda:** sempre o item que os outros dependem primeiro. Se um item travar
por terceiro, ele fica ⏸ e a onda continua nos seguintes.

---

## 5. Critérios de aceite gerais (checklist por função)

- [ ] Problema e usuário escritos.
- [ ] Critério de aceite verificável.
- [ ] Regra no pacote, com teste.
- [ ] Permissão aplicada no servidor.
- [ ] Auditoria registrando a ação.
- [ ] Sem float, sem segredo, sem dado real.
- [ ] Tela com texto de ajuda curto.
- [ ] Typecheck + testes verdes.
- [ ] Resumo para o dono e aprovação antes da próxima.

## 6. Riscos e mitigação

| Risco | Mitigação |
|-------|-----------|
| Link público vazar dados | Token longo e revogável, validade, só o mínimo de dados, teste explícito de "não contém financeiro" |
| Regra automática classificar errado | Sempre sugerir e confirmar; regra desligável; histórico auditado |
| Edição em lote estragar lançamentos | Prévia + bloqueio de itens conciliados + auditoria por item |
| API de mapa/IA consumir custo | Cache, limite mensal, fallback manual, sem chave não quebra |
| Banco/agregador mudar contrato | Isolar atrás de interface; conciliação manual sempre disponível |
| Provedor de NFS-e indisponível | Fila de reenvio, histórico da tentativa, sem duplicar nota |

## 7. O que NÃO fazer neste upgrade

- Não mexer nas "Decisões já tomadas" de `fases.md` (comissão 20%, fatura não é despesa, dobras sem alerta etc.).
- Não expor cachê, comissão ou margem em link público ou versão do grupo.
- Não construir multi-artista, conteúdo/Instagram ou métricas de streaming.
- Não contratar nenhum provedor nem gerar chave sem autorização explícita do dono.
- Não usar dados reais em desenvolvimento.
