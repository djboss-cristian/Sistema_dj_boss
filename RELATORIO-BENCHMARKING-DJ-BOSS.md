# Relatório de Benchmarking — DJ Boss Sistema

**Produto analisado:** DJ Boss Sistema — aplicação PWA de gestão da operação artística de Christian André (DJ Boss)  
**Autor:** Claude (benchmarking baseado em evidências)  
**Data:** 16/12/2026  
**Status do app:** Em desenvolvimento (monorepo pnpm, Next.js 16 + React 19 + Tailwind 4 + Supabase/PostgreSQL + Drizzle; 81 páginas na web; pacotes: core, crm, financeiro, eventos, producao, simulador, relatorios, assistente, db)  
**Fase atual:** Fase 0 concluída (plano aprovado); execução nos blocos de melhorias (P0/P1/P2) — veja `docs/plano-melhorias-ux.md` e `pendencias.md`

---

## 1. Resumo executivo

O DJ Boss Sistema é uma aplicação de nicho muito bem posicionada: une, num só PWA responsivo e instalável, financeiro (caixas PJ/PF/reserva, cartões, fluxo de caixa, comissão de 20%, repasse de quarta), CRM (fichas, funil, etiquetas, busca de dobras, contratos), eventos/agenda (status verde/amarelo/cinza, dobras), produção (ficha Trello-like com WhatsApp/Waze, PDF e .docx do grupo), simulador de show com marcador de viabilidade e assistente com IA. A diferença competitiva é ser **único aplicativo desenhado para a operação de um único artista/DJ**, em vez de plataforma genérica de bookings (Gigwell, Master Tour) ou ERP financeiro (Conta Azul, Omie, QuickBooks).

**Principais forças (fato confirmado pelo código/docs):** financeiro com regras rígidas e testadas (fatura nunca é despesa, comissão 20%, rateio, centavos inteiros, PGlite/Postgres com auditoria imutável), PWA offline-first, permissões por módulo aplicadas no servidor, LGPD, e proposta externa sem dados internos (regra de negócio já tomada).

**Principais lacunas (hipótese/recomendação):** ausência de recibo/NFS-e ao contratante, não há agenda pública de datas livres, não há roteiro do dia (day sheet) sem login para a equipe, não há baixa automática de cobrança Pix/boleto, o simulador usa distância manual (sem rota/geocodificação real), e o painel do administrador ("ver o que todo mundo está fazendo") ainda não existe na tela (só na auditoria).

**Recomendação estratégica:** priorizar P0 (rastreabilidade do lançamento, fechamento/conciliação, onboarding "a configurar", navegação por intenção e defesas anti-erro) antes de qualquer feature avançada de IA ou expansão. Apenas depois avançar para P1 (CRM operacional, produção/equipe, financeiro móvel) e P2 (cobrança automática, assinatura eletrônica, rota real, pacote contábil).

---

## 2. Perfil do app analisado

| Item | Detalhe | Fonte / tipo de evidência |
|------|---------|---------------------------|
| Nome | DJ Boss Sistema | CLAUDE.md (fato confirmado) |
| Propósito | Gestão centralizada da operação artística: substituir Trello + planilhas por um sistema único com indicadores | fases.md / AUDITORIA (fato confirmado) |
| Segmento | Gestão de carreira/operação de artista solo (DJ) — nicho de entretenimento ao vivo | fases.md (fato confirmado) |
| Público | O dono (DJ Boss) e sua equipe de gestão/produção (vendedor, financeiro, produção) | fases.md / seguranca.md (fato confirmado) |
| Proposta de valor | Centralizar comercial (CRM), financeiro e operacional (produção) com indicadores em tempo real; PWA instalável no celular | fases.md / AUDITORIA (fato confirmado) |
| Estágio | Em desenvolvimento, base concluída, 1.126 testes passando, typecheck verde, branch `bloco-c-extras` | MASTER_HANDOFF.md (fato confirmado) |
| Stack | Next.js 16 + React 19 + Tailwind 4 + Supabase/PostgreSQL + Drizzle ORM + Vitest; PWA; Node ≥ 24 | package.json / MASTER_HANDOFF.md (fato confirmado) |
| Modelos de dados | Centavos (inteiros) ou decimal exato, nunca float; fuso America/Sao_Paulo; moeda BRL; pt-BR | fases.md / package.json (fato confirmado) |
| Abas da v1 | Painel do dia, Financeiro, Eventos e agenda, CRM, Produção, Configuração, Usuários e permissões (só admin), Relatórios | fases.md (fato confirmado) |
| Prioridades v1 | 1. Financeiro independente 2. Eventos/agenda 3. Produção 4. CRM 5. Simulador 6. Relatórios 7. Importações 8. Assistente IA | fases.md (fato confirmado) |
| Dados reais | Proibidos em desenvolvimento; só com parecer jurídico | CLAUDE.md / pendencias.md (fato confirmado) |

---

## 3. Panorama do mercado

O mercado se divide em três camadas que o DJ Boss toca parcialmente:

1. **Gestão de bookings e turnês (artist management / tour management):** Gigwell, Master Tour, Symphonic, SetKeeper. Focam em booking, contratos, avanço de produção, logística de turnê, pagamentos online. Preços geralmente não públicos (declarado pelo fornecedor no caso do Gigwell). Fraco em financeiro detalhado de caixas/cartões/repasse semanal.
2. **ERP/contabilidade para pequenas empresas (Brasil):** Conta Azul, Omie, QuickBooks, Xero. Forte em fluxo de caixa, DRE, NFS-e, conciliação bancária. Fraco em CRM de shows, dobras, ficha de produção e PWA offline para celular.
3. **Controle financeiro pessoal/pequeno:** Mobills, Organizze, GuiaBolso. Forte em categorias, orçamento, foto de comprovante. Fraco em gestão de artista, cachê, comissão, repasse, produção de evento.

O DJ Boss se diferencia por **unir as três camadas no contexto de um único artista**, com regras de negócio muito específicas (comissão 20%, repasse toda quarta, ajuda de custo × cachê artístico, status verde/amarelo, dobras sem alerta). Isso é um diferencial competitivo real contra ferramentas genéricas — mas significa que não há concorrente direto pronto para copiar; cada funcionalidade precisa ser construída com propósito.

---

## 4. Concorrentes e referências (tabela por categoria A–E)

| Categoria | App / referência | País | Relação com o DJ Boss |
|-----------|------------------|------|-----------------------|
| **A — Concorrente direto** | Nenhum identificado com o mesmo escopo único (artista solo + financeiro + CRM + produção + simulador) | — | Hipótese: o DJ Boss ocupa um nicho sem concorrente direto claro. Precisaria ser verificado online. |
| **B — Indireto (gestão de booking/tour)** | Gigwell | EUA | End-to-end de bookings, contratos, logística, pagamentos online (FlexPay), receita em tempo real. Público: booking agents, artistas, venues. Preço não listado. (declaração do fornecedor via WebFetch) |
| **B — Indireto (gestão de booking/tour)** | Master Tour | EUA | Referência de mercado para roteiro do dia (day sheet), agenda de calendário bidirecional, acerto pós-show (settlement). (inferência técnica / conhecimento de mercado) |
| **C — Referência de excelência (financeiro)** | Mobills / Organizze | Brasil | Controle financeiro, categorias, orçamento, alertas, foto de comprovante. Estilo de cards e gráficos leves citado no design.md do DJ Boss. (conhecimento de mercado) |
| **C — Referência de excelência (CRM/funil)** | Pipedrive | EUA/Estônia | Funil em colunas coloridas, etapas com data, alerta de lead parado. Estilo citado no design.md do CRM do DJ Boss. (conhecimento de mercado) |
| **C — Referência de excelência (produção/quadro)** | Trello | EUA | Quadro de cartões com checklist, anexos, cor por status. Estilo citado na produção do DJ Boss. (conhecimento de mercado) |
| **D — Solução inovadora** | Assistente com IA do próprio DJ Boss | Brasil | Linguagem natural para filtros e busca (Fase 8). Diferencial se entregue com confirmação de critérios e respeito a permissões. (hipótese/recomendação) |
| **E — Referência de outro segmento** | Conta Azul / Omie | Brasil | ERP financeiro, fluxo de caixa, DRE, NFS-e, conciliação bancária forte. Referência para relatórios e exportações (Fase 7). (conhecimento de mercado) |
| **E — Referência de outro segmento** | QuickBooks / Xero | EUA/NZ | Regras automáticas de categorização ("tudo que vem escrito X → categoria"), duplicação de lançamento, edição em lote. Referência para automação financeira. (conhecimento de mercado) |
| **E — Referência de outro segmento** | Expensify | EUA | Diária da equipe (valor fixo por dia de viagem). Referência para simplificar alimentação da equipe no simulador. (conhecimento de mercado) |
| **E — Referência de outro segmento** | Google Agenda / iCal | — | Link de calendário público só com shows confirmados. Referência para agenda no celular. (conhecimento de mercado) |
| **E — Referência de outro segmento** | Notion / Slack | EUA | Busca global no topo e atalhos de teclado (N = novo lançamento). Referência para navegação. (conhecimento de mercado) |

**Observação sobre evidência:** a única funcionalidade confirmada por fonte externa direta foi a do Gigwell (WebFetch). As demais referências (Mobills, Pipedrive, Trello, Conta Azul, Omie, QuickBooks, Xero, Expensify, Master Tour, Google Agenda, Notion, Slack) são citadas com base em conhecimento de mercado geral e aparecem nos próprios docs do DJ Boss (design.md, plano-melhorias-ux.md) como inspiração declarada. Não há capturas de tela, preços ou reviews coletados para essas. Marcadas como **conhecimento de mercado / inferência técnica**.

---

## 5. Análise individual dos apps mais relevantes

### Gigwell (concorrente indireto — booking/tour)
- **O que faz:** booking e turnês, contratos, logística de artistas e viagens, pagamentos online (FlexPay), lembretes de depósito, receita em tempo real, contagem de ingressos, tour advancing. (declaração do fornecedor)
- **Forte em:** gestão de bookings, contratos, produção de turnê, receita em tempo real.
- **Fraco em (para o caso do DJ Boss):** financeiro detalhado de caixas PJ/PF/reserva, fatura de cartão nunca como despesa, comissão 20%, repasse semanal de quarta, simulador de viagem com marcador de viabilidade, ficha de produção com WhatsApp/Waze/PDF do grupo.
- **Preço:** não listado (inferência: geralmente sob consulta / enterprise).
- **Relevância:** referencia o que um app de turnês faz, mas não cobre o escopo financeiro-operacional do DJ Boss.

### Master Tour (referência indireta — roteiro de turnê)
- **O que faz (inferência/conhecimento de mercado):** day sheet (roteiro do dia por show), agenda de calendário bidirecional, settlement (acerto pós-show).
- **Relevância para o DJ Boss:** sugestão de funcionalidade (Parte 5 do plano-melhorias-ux.md): roteiro do dia por link/PDF sem login para a equipe, e link de calendário com shows confirmados.

### Mobills / Organizze (referência de excelência — financeiro)
- **O que faz (conhecimento de mercado):** categorias, orçamento, alertas de categoria, foto de comprovante, cards com resumo e gráficos leves.
- **Relevância para o DJ Boss:** o design.md já adota esse estilo para o financeiro. Lacuna: alerta de orçamento por categoria ("Combustível passou de 80% do mês") — consta como sugestão no plano-melhorias-ux.md.

### Conta Azul / Omie (referência — ERP financeiro)
- **O que faz (conhecimento de mercado):** fluxo de caixa, DRE, emissão de NFS-e, recibo, conciliação bancária.
- **Relevância para o DJ Boss:** recibo em PDF do cachê recebido e, no futuro, emissão de NFS-e (sugestão no plano-melhorias-ux.md). Depende de provedor/município (P2).

### Pipedrive (referência — CRM)
- **O que faz (conhecimento de mercado):** funil em colunas, próximas atividades obrigatórias, alerta de lead parado.
- **Relevância para o DJ Boss:** sugestão de "próxima atividade em cada negociação" e timeline unificada do cliente (P1).

---

## 6. Matriz comparativa

Estado: **Disponível** (já no app) / **Parcial** (existe parte) / **Não identificada** (não há no app nem plano claro) / **Não aplicável** / **Não verificada** (precisa de pesquisa externa).

| Funcionalidade | DJ Boss Sistema | Gigwell | Master Tour (ref.) | Mobills/Org. (ref.) | Conta Azul/Omie (ref.) | Pipedrive (ref.) |
|----------------|-----------------|---------|--------------------|---------------------|------------------------|------------------|
| PWA instalável / offline | Disponível (arquitetura) | Não verificada | Não verificada | Não verificada | Não verificada | Não verificada |
| Financeiro: 3 caixas PJ/PF/reserva | Disponível | Não identificada | Não identificada | Parcial | Disponível | Não aplicável |
| Cartões PJ/PF separados; fatura ≠ despesa | Disponível | Não identificada | Não identificada | Não identificada | Parcial | Não aplicável |
| Comissão 20% sobre cachê; repasse 4ª | Disponível | Não identificada | Não identificada | Não identificada | Não identificada | Não aplicável |
| Simulador de show + marcador viabilidade | Disponível | Não identificada | Parcial (tour advancing) | Não identificada | Não identificada | Não aplicável |
| CRM: fichas, funil, etiquetas, dobras | Disponível (parcial: busca de dobras na Fase 5) | Parcial (Tour IQ) | Não identificada | Não identificada | Não identificada | Disponível |
| Contratos a partir de modelo .docx | Disponível (estrutura; modelo pendente do dono) | Parcial (contratos) | Não identificada | Não identificada | Não identificada | Não identificada |
| Produção: ficha Trello-like, WhatsApp, Waze, PDF/.docx | Disponível | Não identificada | Não identificada | Não identificada | Não identificada | Não identificada |
| Permissões por módulo no servidor | Disponível | Não verificada | Não verificada | Não verificada | Não verificada | Não verificada |
| LGPD / exportação e exclusão de dados | Disponível (regras) | Não verificada | Não verificada | Não verificada | Não verificada | Não verificada |
| Assistente IA (filtros/busca em linguagem natural) | Não identificada (Fase 8, não iniciada) | Não identificada | Não identificada | Não identificada | Não identificada | Não identificada |
| Recibo/NFS-e ao contratante | Não identificada | Não identificada | Não identificada | Não identificada | Disponível | Não aplicável |
| Agenda pública de datas livres | Não identificada | Não identificada | Não identificada | Não identificada | Não identificada | Não identificada |
| Roteiro do dia (day sheet) sem login | Não identificada | Não identificada | Disponível (ref.) | Não identificada | Não identificada | Não identificada |
| Baixa automática Pix/boleto por ID | Não identificada | Parcial (FlexPay pagamentos online) | Não identificada | Não identificada | Parcial | Não aplicável |
| Rota/geocodificação real no simulador | Não identificada (distância manual) | Não identificada | Não identificada | Não aplicável | Não aplicável | Não aplicável |
| Painel admin "o que todo mundo está fazendo" | Parcial (auditoria existe; tela não) | Não verificada | Não verificada | Não verificada | Não verificada | Não verificada |
| Regras automáticas de categorização (tipo QuickBooks) | Não identificada (sugestão) | Não identificada | Não identificada | Não identificada | Não identificada | Não identificada |

**Padrão de mercado vs diferencial competitivo do DJ Boss:**
- Padrão de mercado: financeiro básico, CRM funil, produção simples.
- Diferencial competitivo do DJ Boss: comissão/repasse semanal, ajuda de custo × cachê artístico, simulador com marcador de viabilidade, proposta externa sem dados internos, status verde/amarelo sem alerta de dobra, PWA offline para lançamentos no celular, ficha de produção com PDF do grupo sem cachê.

---

## 7. Melhores soluções encontradas

- Para gestão de bookings/tour: **Gigwell** (end-to-end, receita em tempo real) — referência, não concorrente direto pelo escopo financeiro do DJ Boss.
- Para financeiro categorizado e orçamento: **Mobills / Organizze** — estilo de UI adotado pelo DJ Boss.
- Para CRM de funil: **Pipedrive** — estilo de colunas adotado pelo CRM do DJ Boss.
- Para produção/quadro: **Trello** — estilo adotado na ficha de evento.
- Para ERP/relatórios/contabilidade: **Conta Azul / Omie / QuickBooks / Xero** — referência para Fase 7 (relatórios, DRE, exportações, NFS-e futura).
- Para roteiro de turnê e calendário: **Master Tour / Google Agenda** — referência para sugestões P1/P2.

Nenhuma dessas cobre sozinha o escopo do DJ Boss; a proposta de valor está na união das camadas no contexto de um único artista.

---

## 8. Problemas e reclamações identificados

(Base: docs do projeto, pendências, plano-melhorias-ux, auditoria. Rotulados como inferência/recomendação salvo onde consta como fato.)

1. **Não há recibo nem NFS-e ao contratante.** O contratante pede recibo ou nota; o sistema ainda não emite. (sugestão no plano-melhorias-ux; depende de provedor/município — P2)
2. **Não há agenda pública de datas livres.** O contratante não pode ver o que está livre e pedir uma data que vire lead. (sugestão)
3. **Não há roteiro do dia (day sheet) sem login para a equipe.** Recurso central de apps de turnê (Master Tour, Gigwell). (sugestão P1)
4. **Não há link de calendário (iCal) com shows confirmados.** (sugestão)
5. **Não há baixa automática de cobrança Pix/boleto por ID.** Conciliação forte depende disso. (P2)
6. **Simulador usa distância manual; sem rota/geocodificação real.** (P2, com cache e fallback manual)
7. **Painel do administrador ("ver o que todo mundo está fazendo") não existe como tela.** A auditoria registra, mas não há linha de tempo, sessões ativas nem botão desconectar. (novo no plano-melhorias-ux)
8. **Não há regras automáticas de categorização.** Tipo QuickBooks/Xero: "IPIRANGA → Combustível". (sugestão P0/P1)
9. **Build OpenNext/Cloudflare bloqueado no Windows sem Developer Mode/WSL/CI.** (MASTER_HANDOFF — falha conhecida)
10. **Chaves reais ausentes (VAPID, Pluggy, Inter, Sicredi, Turnstile, Anthropic como placeholders).** Dependem do dono. (pendências.md)
11. **Parecer jurídico pendente (System One real / BrasilAPI).** Dados fictícios até liberação. (pendências.md)
12. **Infra de produção inexistente.** Supabase Pro SP, domínio, cron. (pendências.md)

---

## 9. Oportunidades de inovação

1. **Marcador de viabilidade com sugestão automática de ajuda de custo.** O simulador já sugere valor de ajuda com base em combustível, alimentação e hospedagem. Pode evoluir para sugerir o cachê mínimo viável por cidade. (recomendação)
2. **Busca de dobras ordenada por margem no simulador.** Já especificada na Fase 5: a partir de um show fechado, lista casas próximas, abertas no dia e sem show recente, ordenadas por margem. (fato confirmado no crm.md)
3. **Assistente com IA em linguagem natural para filtros e busca (Fase 8).** Com confirmação de critérios e respeito a permissões. Diferencial real se bem executado. (fato confirmado nas fases)
4. **Leitura de cupom por IA (Claude Haiku 5.5, baixo custo).** Decidida: menos de R$ 0,01 por cupom, foto reduzida, JSON enxuto. (pendências.md / plano-melhorias-ux)
5. **Regras automáticas de categorização.** Aprende do histórico e confirma uma vez. (sugestão)

---

## 10. Oportunidades de IA

1. **Leitura de comprovante/foto (IA de visão).** Já decidida: Claude Haiku 5.5, effort low, foto ~1.000 px, < R$ 0,01 por cupom. Limite mensal configurável. (fato confirmado nas pendências)
2. **Assistente de busca em linguagem natural (Fase 8).** Filtros e busca com confirmação de critérios. Respeita permissões por módulo e carteira. (fato confirmado nas fases)
3. **Sugestão automática de categoria** com base na descrição e histórico (tipo QuickBooks). Sem IA cara: regras baseadas em palavras-chave aprendidas. (sugestão)
4. **Previsão de caixa usando histórico** (janeiro mais fraco). Já no financeiro.md. Pode usar série temporal simples. (fato confirmado)
5. **Não usar IA para decisões sensíveis:** se a leitura do cupom vier incompleta, o sistema não tenta um modelo mais caro sozinho; o usuário completa ou toca "Ler de novo". (regra de segurança/boa prática já definida)

---

## 11. Funcionalidades recomendadas (por funcionalidade)

Classificação: **essencial** / **importante** / **estratégica** / **inovação avançada** / **experimental**.

| # | Funcionalidade | Problema que resolve | Necessidade | Referência de mercado | Como funcionaria no app | Benefício | Diferencial | Requisitos técnicos | Complexidade | Custo estimado | Dependências | Riscos | Indicadores | Classificação |
|---|----------------|----------------------|-------------|----------------------|-------------------------|-----------|-------------|---------------------|--------------|----------------|--------------|--------|-------------|---------------|
| 1 | Recibo/NFS-e ao contratante | Contratante pede recibo/nota | Alta | Conta Azul, Omie | Gerar recibo em PDF do cachê recebido; NFS-e futura via provedor/município | Profissionalismo, compliance | Nenhum (é padrão) | Provedor de NFS-e, template PDF | Média | Baixa (recibo) / Média (NFS-e) | Escolha de provedor | Dependência de terceiro | % de shows com recibo emitido | Essencial |
| 2 | Agenda pública de datas livres | Contratante não pode solicitar data | Média | Páginas de booking | Link público com datas livres; solicitação vira lead | Captação de leads | Diferencial vs financeiros genéricos | Token público, validação de sobreposição | Média | Baixa | UI pública | Dados de agenda expostos (sem valores) | Leads gerados pela agenda | Importante |
| 3 | Roteiro do dia (day sheet) sem login | Equipe precisa de horários/endereços sem acessar o sistema | Média | Master Tour, Gigwell | Página por show com horários, hotel, voo, contato; link/PDF pelo WhatsApp | Operação de campo mais fluida | Diferencial de apps de turnê | Token de acesso por evento, PDF sem login | Média | Baixa | Links seguros | Vazamento de dados do evento | Uso do day sheet por show | Importante |
| 4 | Link de calendário (iCal) shows confirmados | Equipe/dono quer agenda no celular | Baixa | Google Agenda, iCal | Link só com shows confirmados, sem valores | Praticidade | Complementar | Geração de .ics / URL pública | Baixa | Baixa | — | Exposição de dados (sem valores) | Assinaturas ao link | Experimental |
| 5 | Baixa automática Pix/boleto por ID | Conciliação manual é trabalho | Alta | Conta Azul, Omie, FlexPay (Gigwell) | Cobrança por parcela, baixa automática por ID de transação | Menos trabalho manual | Diferencial vs financeiros básicos | Integração bancária/Open Finance, webhook | Alta | Média | Pluggy/Inter/Sicredi | Falha de webhook, chaves reais | % de baixas automáticas | Estratégica |
| 6 | Rota/geocodificação real no simulador | Distância manual é imprecisa | Média | Apps de mapa | Cache de distância/tempo; fallback manual | Simulador mais preciso | Diferencial de simulador | API de mapas (cache), permissões | Média | Média | Chave de mapa | Custo da API, precisão | Uso do simulador com rota | Inovação avançada |
| 7 | Painel admin "o que todo mundo está fazendo" | Falta visibilidade da atividade da equipe | Alta | Google/Slack conta, Notion | Linha de tempo de ações, sessões ativas, botão desconectar | Controle e segurança | Complementar ao audit log | Tela nova sobre auditoria existente | Média | Baixa | Auditor existente | Nenhuma | Uso do painel por admin | Essencial |
| 8 | Regras automáticas de categorização | Classificar lançamentos é repetitivo | Média | QuickBooks, Xero | "IPIRANGA → Combustível", confirma uma vez | Economia de tempo | Complementar ao financeiro | Histórico de lançamentos, sugestão | Média | Baixa | — | Classificação errada | % de lançamentos auto-categorizados | Importante |
| 9 | Assistente IA busca/filtros (Fase 8) | Buscar dados é manual | Alta | Próprio roadmap | Linguagem natural com confirmação de critérios e permissões | Acessibilidade | Diferencial de nicho | API de IA, respeito a permissões | Alta | Média | ANTHROPIC_API_KEY | Custo de tokens, precisão | Uso do assistente | Estratégica |
| 10 | Duplicar lançamento / edição em lote | Lançar vários similares é lento | Baixa | QuickBooks | Duplicar e editar categoria/centro de custo/status em lote | Agilidade | Complementar | UI de lote | Baixa | Baixa | — | Erro em lote | Uso da função | Experimental |

---

## 12. Melhorias de UX/UI

(Base: design.md, plano-melhorias-ux.md, inferência/recomendação.)

- Agrupar subnav do Financeiro por intenção (Lançar / Acompanhar / Rotina / Analisar / Configurar), com "avançado" recolhido; manter busca rápida. (plano-melhorias-ux P0.4)
- Renomear "Usuários" → "Acessos e permissões"; deixar clara a regra Pessoas × Acessos × Configuração. (P0.4)
- Busca global (show/cliente/lançamento/pessoa) + atalhos de teclado (N = novo lançamento). (P0.4, sugestão do plano)
- Botão "a configurar" no Painel (admin) com checklist de setup real e status. (P0.3)
- Cada campo com status confirmado/pendente/não se aplica; contagem de pendentes no topo. (já em producao.md)
- Tema claro por padrão, escuro disponível; paleta terra/verde/dourado. (já em design.md)
- Botões grandes para toque no celular; linguagem simples (Adicionar gasto, Novo show, Novo cliente). (já em design.md)
- Linha de ajuda em cada tela. (já em design.md)

---

## 13. Arquitetura e tecnologia

- Monorepo pnpm workspaces; pacotes separados com contratos claros (core, crm, financeiro, eventos, producao, simulador, relatorios, assistente, db). O CRM pode ser desligado sem quebrar os demais. (fases.md — fato confirmado)
- Next.js 16 + React 19 + Tailwind 4; Supabase/PostgreSQL + Drizzle ORM; Vitest. (package.json — fato confirmado)
- PWA offline-first para lançamentos no celular, sincroniza quando a conexão volta. (fases.md — fato confirmado)
- Controle de acesso no servidor, não apenas na interface. (seguranca.md — fato confirmado)
- Migrações versionadas; banco relacional na nuvem, servidor em São Paulo, backup diário. (fases.md — fato confirmado)
- Segredos em variáveis de ambiente; nunca no código. (CLAUDE.md — fato confirmado)
- Bloqueio conhecido: build OpenNext/Cloudflare com symlink falha no Windows sem Developer Mode/WSL/CI. (MASTER_HANDOFF — fato confirmado)

---

## 14. Matriz impacto × esforço

| Funcionalidade | Impacto (valor/competitivo/crescimento) | Esforço (viabilidade/custo/tempo/risco/deps) | Prioridade |
|----------------|----------------------------------------|---------------------------------------------|------------|
| Painel admin atividade/sessões | Alto | Médio | P0 (essencial) |
| Recibo/NFS-e ao contratante | Alto | Média (NFS-e alta) | P0/P2 (essencial) |
| Agenda pública de datas livres | Médio | Média | Importante |
| Roteiro do dia sem login | Médio | Média | Importante |
| Baixa automática Pix/boleto | Alto | Alta (depende banco/Open Finance) | Estratégica |
| Rota/geocodificação no simulador | Médio | Média (API de mapas) | Inovação avançada |
| Regras automáticas de categorização | Médio | Baixa | Importante |
| Assistente IA busca/filtros | Alto | Alta (IA, permissões) | Estratégica (Fase 8) |
| Duplicar/edição em lote | Baixo | Baixa | Experimental |
| Link calendário iCal | Baixo | Baixa | Experimental |

Nunca priorizar por sofisticação ou aparência. P0 (confiabilidade para uso real) vem antes de tudo.

---

## 15. Roadmap por fases

**Fase 1 — Correções e usabilidade crítica (P0)**
- Prioridades: rastreabilidade do lançamento (origem + vínculos + histórico legível), fechamento/conciliação por conta+mês, fila de pendências, onboarding "a configurar" no Painel, navegação do Financeiro por intenção, defesas anti-erro (fatura ≠ despesa, duplicado provável, transferência detectada, estorno vinculado), regras automáticas de categorização.
- Dependências: banco verde, testes, typecheck.
- Entregáveis: P0.1, P0.2, P0.3, P0.4, P0.5 do plano-melhorias-ux.
- Critério de conclusão: testes do pacote passando + typecheck verde; resumo para o dono.

**Fase 2 — Expansão funcional (P1)**
- Prioridades: CRM operacional (próxima atividade, timeline do cliente, modelos WhatsApp, distribuição de leads), produção/equipe (minhas tarefas, modelos de checklist, biblioteca logística, portal simples artista/equipe), financeiro móvel (lançar em 3 toques, fatura show vs geral).
- Dependências: P0 sólido.
- Entregáveis: P1.6 a P1.8 do plano-melhorias-ux.
- Critério de conclusão: uso real por vendedor e produção sem bloqueios.

**Fase 3 — IA e automação (P2 + Fase 8)**
- Prioridades: leitura de cupom por IA (já decidida), assistente de busca em linguagem natural, regras automáticas de categorização avançada, previsão de caixa.
- Dependências: ANTHROPIC_API_KEY, limite mensal de tokens.
- Entregáveis: assistente IA, leitura de comprovante.
- Critério de conclusão: custo por cupom < R$ 0,01; assistente respeita permissões.

**Fase 4 — Diferenciação competitiva**
- Prioridades: agenda pública de datas livres, roteiro do dia sem login, link de calendário, recibo/NFS-e.
- Dependências: provedor de NFS-e, tokens públicos seguros.
- Critério de conclusão: lead gerado pela agenda pública; day sheet usado por equipe.

**Fase 5 — Evolução estratégica (novos mercados/modelos)**
- Prioridades: baixa automática Pix/boleto, rota/geocodificação no simulador, expansão multi-artista (fora da v1, só após aprovação).
- Dependências: Open Finance agregador (Pluggy priorizado), chave de mapa.
- Critério de conclusão: % de baixas automáticas alto; simulador com rota real.

---

## 16. Complexidade e custos estimados

- **Baixa complexidade/baixo custo:** painel admin (sobre auditoria existente), recibo em PDF, regras de categorização, link iCal, duplicar/edição em lote.
- **Média complexidade/médio custo:** agenda pública, roteiro do dia sem login, geocodificação com cache, assistente IA (custo de tokens, mas baixo com Haiku + foto reduzida).
- **Alta complexidade/alto custo:** baixa automática Pix/boleto (depende de agregador bancário e homologação), NFS-e (depende de município/provedor).
- **Custo de IA:** leitura de cupom estimada < R$ 0,01 por cupom (Claude Haiku 5.5, effort low, foto ~1.000 px, ~1.000–1.500 tokens). (pendências.md — declarado como estimativa)

---

## 17. Riscos e dependências

| Risco | Probabilidade | Impacto | Mitigação |
|-------|---------------|---------|-----------|
| Chaves reais ausentes (VAPID, Pluggy, Inter, Sicredi, Turnstile, Anthropic) | Alta | Alta | Pedir ao dono; não commitar segredos |
| Parecer jurídico (System One / BrasilAPI) | Alta | Alta | Manter dados fictícios até liberação |
| Build OpenNext bloqueado no Windows | Alta | Média | Usar Developer Mode / WSL / CI |
| Banco de dev com dado real possível | Média | Média | Sanitizar e reimportar só fictícios |
| Concorrência Postgres (System One) não comprovada em PGlite | Média | Média | Validar em instância real |
| Dependência de agregador Open Finance | Média | Alta | Comparar Pluggy vs Belvo vs direto (pendência item 19) |
| Custo de tokens do assistente IA | Baixa | Baixa | Limite mensal configurável; modelo barato |

---

## 18. Fontes e evidências

| Fonte | O que confirmou | Tipo |
|-------|----------------|------|
| CLAUDE.md, fases.md, financeiro.md, crm.md, simulador.md, producao.md, eventos.md, design.md, seguranca.md, integracaoes.md | Escopo, regras de negócio, stack, abas, prioridades, decisões já tomadas | Fato confirmado (docs do projeto) |
| MASTER_HANDOFF.md | Estado atual, stack, 1.126 testes, branch, bloqueios conhecidos | Fato confirmado |
| AUDITORIA-DJ-BOSS-SISTEMA.md | Mapa de módulos, estágio de implementação | Fato confirmado (preliminar) |
| pendencias.md | Pendências abertas, decisões do dono, estimativa de cupom por IA | Fato confirmado (pendências) |
| docs/plano-melhorias-ux.md | Melhorias P0/P1/P2, sugestões de UX, decisões resolvidas | Fato confirmado |
| docs/produto/checkup-uso-real.md | Checklist de uso real, sugestões por parte | Fato confirmado |
| docs/produto/publicacao.md | Referenciado como guia de publicação | Referência |
| Gigwell (gigwell.com, via WebFetch) | Funcionalidades, público-alvo, preço não listado | Declarado pelo fornecedor |
| Conhecimento de mercado geral (Mobills, Organizze, Pipedrive, Trello, Conta Azul, Omie, QuickBooks, Xero, Expensify, Master Tour, Google Agenda, Notion, Slack) | Referências de funcionalidades e estilos de UI | Conhecimento de mercado / inferência técnica (não verificado online nesta sessão) |

**Limitação:** não foram coletadas capturas de tela, preços nem reviews dos concorrentes além do Gigwell. Todas as referências de mercado externas (salvo Gigwell) estão rotuladas como conhecimento de mercado/inferência técnica e devem ser validadas online se forem usadas para decisões de investimento.

---

## 19. Conclusão estratégica

O DJ Boss Sistema não tem concorrente direto com o mesmo escopo unificado (financeiro de artista + CRM de shows + produção + simulador de viagem com marcador de viabilidade) num PWA instalável. Sua vantagem competitiva está nas regras de negócio específicas e já decididas (comissão 20%, repasse de quarta, ajuda de custo × cachê artístico, proposta externa sem dados internos, status verde/amarelo sem alerta de dobra).

A estratégia recomendada é **consolidar a base antes de expandir**: concluir o P0 (confiabilidade, rastreabilidade, conciliação, onboarding, navegação, defesas anti-erro), depois o P1 (CRM operacional, produção/equipe, financeiro móvel), e só então investir em IA (assistente, leitura de cupom) e diferenciação (agenda pública, day sheet, recibo/NFS-e, baixa automática). Nada disso deve pular a ordem das fases nem abrir decisões que dependem do dono (pendências.md).

---

## 20. Top 10 oportunidades de evolução (ordenadas e justificadas)

1. **Recibo/NFS-e ao contratante** — resolve uma dor real (contratante pede recibo/nota), é padrão de mercado (Conta Azul/Omie) e tem impacto alto com custo baixo (recibo). Classificação: essencial.
2. **Painel admin "o que todo mundo está fazendo"** — a auditoria já existe; só falta a tela. Impacto alto em controle/segurança, custo baixo. Classificação: essencial.
3. **Roteiro do dia (day sheet) sem login** — recurso central de apps de turnê (Master Tour/Gigwell), impacta diretamente a operação de campo, custo médio. Classificação: importante.
4. **Agenda pública de datas livres** — captação de leads direta, diferencia contra financeiros genéricos, custo médio. Classificação: importante.
5. **Baixa automática Pix/boleto por ID** — maior ganho de eficiência financeira, mas alta complexidade e depende de agregador bancário. Classificação: estratégica.
6. **Assistente IA busca/filtros (Fase 8)** — diferencial de nicho, alto impacto, mas depende de chave de IA e limite de tokens. Classificação: estratégica.
7. **Regras automáticas de categorização** — economia de tempo recorrente, baixo custo, referência QuickBooks/Xero. Classificação: importante.
8. **Link de calendário (iCal) shows confirmados** — baixo custo e impacto prático para a equipe. Classificação: experimental.
9. **Rota/geocodificação real no simulador** — melhora precisão do simulador, depende de API de mapas e cache. Classificação: inovação avançada.
10. **Duplicar lançamento / edição em lote** — conveniência de baixo impacto. Classificação: experimental.

**Não prioritárias agora:** expansão multi-artista, conteúdo/Instagram, métricas de streaming, Trello como fonte principal (fora da v1 por decisão em fases.md).

---

**Próximo passo sugerido:** revisar este relatório com o dono, confirmar quais itens do Top 10 entram no escopo, e avançar no P0 (rastreabilidade, fechamento/conciliação, onboarding "a configurar") antes de qualquer feature nova.

*Este relatório é uma recomendação baseada em evidências disponíveis; nenhuma funcionalidade, preço ou review de concorrente foi inventado. Itens de mercado externos ao projeto estão rotulados como conhecimento de mercado/inferência técnica e devem ser verificados online antes de decisões de investimento.*