# Registro da sessão — Funcionalidade de "Garimpo" (prospecção por região) no CRM

Data de geração: 2026-12-08  
Branch atual: `bloco-c-extras`

---

## 1. Objetivo

Escopo inicial: desenhar, junto com o dono (DJ Boss), uma **funcionalidade dentro do CRM** que permita prospecionar leads por região, com foco em **casas noturnas, eventos, produtores, prefeituras e clubes**.

Meta principal: criar uma **mecânica prática e segura** para que, a partir de uma região selecionada, o usuário consiga coletar e organizar **nome, Instagram, telefone, e-mail e localização no Google Maps** de prospects, e levá-los até o funil de leads **apenas após validação humana**.

Secundário: avaliar se já existe algo no mercado que resolva essa dor, para decidir se construímos ou adotamos ferramenta existente.

---

## 2. Onde paramos

- **Nenhum código foi alterado nesta sessão.** Toda a conversa foi de análise, levantamento de opções e definição de escopo conceitual.
- Estado do repositório permanece o da branch `bloco-c-extras` (git status inicial fornecido pelo ambiente), sem commits novos desta sessão.
- Documentação de referência lida/consultada:
  - `CLAUDE.md` (regras gerais, fases, LGPD, dados fictícios)
  - `fases.md` (fases, decisões tomadas, "o que não fazer")
  - `crm.md` (CRM: ficha, etiquetas, funil, dobras, importação)
  - `integracoes.md` (integrações, assistente Fase 8)
  - `pendencias.md` (item 11 — parecer jurídico sobre dados da agência)
  - `docs/plano-melhorias-ux.md` (prioridades P0/P1)
  - Código existente do CRM (`apps/web/src/app/(app)/crm/*`, `packages/crm/src/*`, `packages/db/src/schema.ts`) — apenas leitura, para entender estrutura atual (clientes, etiquetas, filtros, leads, importação, dobras).

### O que já está funcionando no CRM (reaproveitável para o Garimpo)
- Lista de clientes com filtros (cidade, UF, etiqueta, estágio, dia de funcionamento, sem show há X meses, incompletos).
- Filtros salvos com nome por usuário.
- Etiquetas editáveis por grupo (`GRUPOS_ETIQUETA` em `packages/crm/src/regras.ts`), incluindo tipo de evento, região/grupo de rota, origem, temperatura, estágio.
- Importação de planilha (nome + telefone, cria "cadastro incompleto", evita duplicados por telefone/CNPJ).
- Formulário público de lead (`receberLead` em `packages/crm/src/leads.ts`) — cria cliente incompleto + negociação etapa "lead".
- Busca de dobras e planejamento de rota (Fase 5).
- Reativação e painel.

### O que NÃO existe ainda (gap)
- Tela de "prospecção por região".
- Formulário de coleta assistida (nome/Instagram/telefone/e-mail/Maps).
- Fila de revisão ("garimpado" antes de virar cliente).
- Gerador de links de busca (Google Maps/Instagram/Google) por região.
- Integração com Places API (Google) — apenas avaliada, não implementada.
- Persistência de "sessões de prospecção".

---

## 3. O que mudou (decisões/abordagens discutidas)

1. **Escopo refinado pelo dono**: abrangência geográfica deve considerar **dobras por região** (raio a partir de um show confirmado pode ser interessante), e não só cidade+UF. Isso sugere reaproveitar a infraestrutura de localização/dobras (`localizacao.ts`, coordenadas).
2. **Dados prioritários do prospect**: nome, Instagram da casa, telefone, e-mail e localização no Google Maps. Instagram é campo de alta prioridade (não existe em Places API).
3. **Validação humana obrigatória**: todo prospect vindo dessa ferramenta entra numa **fila de revisão** ("garimpado") antes de virar cliente/lead. Isso foi reforçado pelo dono ("prospectes que vem dessa ferramenta tem que ser um pra revisar").
4. **Avaliação de mercado**: não existe base pronta no Brasil com nome+Instagram+telefone+e-mail+Maps para casas noturnas/produtores. Existem pedaços (Maps, Instagram, Receita, portais de evento), mas nenhum completo e limpo. Scraping automático foi descartado por risco.
5. **Recomendação de MVP**: Opção A (coleta assistida com atalhos de busca) + Opção C (template de planilha) como MVP; Opção B (Places API) só depois, com parecer jurídico e orçamento.
6. **LGPD/parecer jurídico**: confirmado que o item 11 do `pendencias.md` se aplica. Qualquer armazenamento de contatos de terceiros exige validação humana e minimização.
7. **Não enviar mensagens em massa** (regra do projeto) — a ferramenta deve ser "1 a 1", com log na timeline.

---

## 4. O que falhou e por que falhou (DESTAQUE PRINCIPAL)

> **Importante:** todos os itens abaixo estão explicitamente marcados com `[FALHA]` para evitar repetição na próxima sessão.

- `[FALHA]` **Tentativa inicial de leitura de schema em caminho inexistente**: buscou `packages/db/src/schema/crm.ts`, que não existe (schema único em `packages/db/src/schema.ts`). Causa: suposição de estrutura de pastas não verificada. Impacto: perda de um round-trip; corrigido lendo `schema.ts` diretamente.
- `[FALHA]` **Pedido de "gerar links de forma automática e completa" é tecnicamente inviável no MVP sem risco**: Google Places API não fornece Instagram nem e-mail; scraping de Instagram/Maps viola ToS e pode bloquear conta/IP. Causa raiz: expectativa de "extração direta e completa" conflita com limites de APIs públicas e termos de uso. A mitigação foi redefinir a mecânica para "coleta assistida" (atalhos de busca + entrada manual validada).
- `[FALHA]` **Ambiguidade inicial do pedido ("gerar leads")**: o texto inicial era confuso (ditado com erros), o que levou a uma interpretação inicial mais genérica. Causa: comunicação por voz/transcrição imprecisa. Mitigação: pedir confirmação e estruturar perguntas fechadas.
- `[FALHA]` **Nenhuma implementação foi feita nesta sessão**: a sessão ficou apenas em análise/escopo. Causa: decisões do dono ainda pendentes (6 perguntas abertas) e necessidade de alinhamento antes de código. Impacto: nada para commitar; a próxima sessão precisa começar pelos clarificações.
- `[FALHA]` **Risco de LGPD/parecer jurídico não resolvido**: o item 11 do `pendencias.md` exige parecer antes de importar dados de terceiros. Qualquer solução que armazene contatos públicos de casas/produtores precisa desse parecer. Causa: dependência externa (decisão do dono + jurídico). Impacto: bloqueia implementação de coleta automática; MVP de coleta assistida (usuário cola, valida) é o caminho viável.
- `[FALHA]` **Não foi possível validar se existe solução de mercado pronta**: não há pesquisa online feita nesta sessão (sem web search). A avaliação foi baseada em conhecimento interno. Causa: ferramenta de busca não utilizada. Se necessário, rodar pesquisa real na próxima sessão antes de decidir compra de ferramenta.
- `[FALHA]` **Escopo de "links mais completos possíveis" não foi fechado**: o dono quer "nome, Instagram, telefone, e-mail, Maps", mas a completude depende de fonte e de validação. Sem definir quais campos são obrigatórios vs. opcionais na fila de revisão, risco de UX confusa. Causa: pendência de decisão do dono (pergunta 3 do escopo).

---

## 5. Próximo passo

**Ação imediata e prioritária ao abrir a nova conversa:**

1. **Confirmar as 6 perguntas de escopo** (região, tipos alvo, campos obrigatórios, criar lead ou só cliente, localização no menu, preparar gancho para Places API). Sem isso, não iniciar código.
2. **Registrar decisões do dono em `pendencias.md`** (se envolverem parecer jurídico, orçamento de API, ou política de dados).
3. **Se aprovado**, criar o **plano de implementação** (arquivos, server actions, componentes, migração se necessário, testes) para o **MVP 1** — tela "Garimpo" com:
   - Form de região (UF + cidade, opcional raio a partir de lat/lng de dobra)
   - Gerador de links de busca (Google Maps, Instagram, Google) abrindo em abas
   - Formulário de coleta assistida (nome*, tipo, Instagram, telefone, e-mail, link Maps, observação)
   - Fila de revisão ("garimpado") com ações Validar/Revisar/Descartar
   - Ao validar: criar Cliente (cadastro incompleto) + etiquetas (Origem: Garimpo, tipo alvo, região) + opcional Negociação etapa lead
4. **Testes**: regras puras em `packages/crm` (montagem de URLs de busca, normalização de Instagram/telefone) com Vitest, seguindo padrão do projeto.
5. **Documentação**: atualizar `crm.md` com seção "Prospecção por região (Garimpo)" e, se necessário, `fases.md`/`integracoes.md`.

**Recomendação de entrada para a próxima sessão:** responder as 6 perguntas em uma mensagem curta (ex.: "1. cidade+UF e raio opcional, 2. fixos, 3. nome+instagram obrigatórios, 4. cliente+lead opcional, 5. aba Garimpo, 6. sim") para destravar o MVP.

---

## Anexos rápidos (contexto técnico relevante)

- **Pacotes envolvidos**: `packages/crm` (regras, clientes, leads, filtros, dobras), `packages/db` (schema), `apps/web` (rotas, ações, componentes).
- **Arquivos-chave a tocar no MVP (provável)**:
  - `apps/web/src/app/(app)/crm/prospeccao/page.tsx` (nova)
  - `apps/web/src/app/(app)/crm/acoes.ts` (novas server actions)
  - `apps/web/src/app/(app)/crm/componentes.tsx` (`AbasCrm` — nova aba "Garimpo")
  - `packages/crm/src/regras.ts` (novas regras puras: montagem de URLs, normalização de Instagram)
  - `packages/crm/src/index.ts` (exportar novas funções)
  - `packages/crm/src/*.test.ts` (novos testes)
- **Etiquetas sugeridas** (verificar/criar): `Origem: Garimpo`, tipos alvo (`casa_noturna`, `casa_eventos`, `produtor`, `prefeitura_clube`, `outro`), região/grupo de rota (já existe).
- **Permissões**: reutilizar `exigirModulo('crm')` e checagem de carteira (vendedor vê só os seus).

---

_Fim do registro. Carregar este arquivo na próxima sessão para retomar sem perda de contexto._