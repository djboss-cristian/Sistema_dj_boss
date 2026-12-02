# Fase 0: plano, stack, nuvem e modelo de dados

Status: **aprovado pelo dono em 02/12/2026** (Supabase + Vercel, São Paulo).
Data: 02/12/2026.

## Decisões registradas na aprovação
- Nuvem: Supabase (`sa-east-1`) + Vercel (`gru1`). Alternativa AWS descartada.
- Comissão do escritório: 20% sobre o **valor bruto do show**, antes de qualquer despesa. É despesa variável ligada ao show (financeiro.md).
- Repositório Git na pasta `DJ Boss Sistema`.
- Testes automatizados do banco rodam em PGlite (PostgreSQL em processo, sem Docker). A aplicação usa um projeto Supabase de desenvolvimento, só com dados fictícios.

---

## 1. Skills (confirmação pedida em fases.md e pendencias.md, item 12)

Todas as skills citadas em fases.md estão instaladas:
superpowers:writing-plans, superpowers:test-driven-development, superpowers:verification-before-completion,
superpowers:systematic-debugging, frontend-design, design-system, anthropic-skills:pdf,
anthropic-skills:docx, anthropic-skills:xlsx, dataviz.

Observação: `frontend-design` e `design-system` aparecem sem o prefixo `anthropic-skills:`. São as mesmas funções.

---

## 2. Fornecedor de nuvem (recomendação)

**Recomendado: Supabase (banco, login, arquivos) + Vercel (aplicação), as duas em São Paulo.**

| Peça | Serviço | Região |
|---|---|---|
| Banco PostgreSQL, login com dois fatores, arquivos (comprovantes, riders, PDFs) | Supabase, plano Pro | `sa-east-1` (São Paulo, infraestrutura AWS) |
| Aplicação web/PWA e funções do servidor | Vercel, plano Pro | `gru1` (São Paulo) |

Por quê:
- Banco e arquivos ficam no Brasil (bom para LGPD).
- Backup diário automático incluso no Pro; dá para ligar recuperação ponto a ponto (PITR) depois.
- Criptografia em trânsito e em repouso já vem pronta.
- Pouca manutenção de servidor para uma equipe pequena.
- Custo de partida aproximado: US$ 25/mês (Supabase Pro) + US$ 20/mês por pessoa que publica na Vercel. **Preços a confirmar na contratação.** O plano gratuito da Vercel não pode ser usado comercialmente.

Alternativa: AWS direto em São Paulo (RDS + ECS ou App Runner). Mais controle, mais manutenção e custo maior. Só vale se o dono quiser um único fornecedor.

O login com dois fatores usa app autenticador (TOTP). O suporte a chave de acesso (passkey) no Supabase será confirmado no início da Fase 1. Se não houver, implementamos com WebAuthn no próprio servidor.

---

## 3. Stack sugerida

- **Linguagem:** TypeScript em tudo.
- **Aplicação:** Next.js (React), uma só aplicação responsiva.
- **PWA e offline:** Serwist (service worker) + IndexedDB (Dexie) com **fila de envio**. Cada lançamento feito offline recebe um identificador único gerado no celular, então reenviar não duplica.
- **Banco:** PostgreSQL. **Migrações versionadas** com Drizzle (arquivos SQL no repositório).
- **Acesso no servidor:** toda leitura e escrita passa pelo servidor, que checa módulo, nível e carteira. O banco reforça com Row Level Security (RLS).
- **Dinheiro:** `bigint` em centavos. Percentuais em pontos-base inteiros (20% = 2000). Nenhum `float`.
- **Datas:** gravadas em UTC; exibidas em America/Sao_Paulo; listas no formato `DD/MM - Nome do show`.
- **Visual:** Tailwind CSS + componentes shadcn/ui, tema claro padrão e escuro, paleta terra/verde/dourado (design.md, lido na Fase 1).
- **Validação:** Zod (mesmo esquema na tela e no servidor).
- **Documentos:** contrato e ficha .docx com docxtemplater (modelo com `{campos}`); PDF gerado a partir do HTML da ficha.
- **Testes:** Vitest (regras e permissões, contra um Postgres real de teste) e Playwright (fluxos na tela e offline).
- **Organização em pacotes (monorepo pnpm):**

```
apps/web            telas, PWA e rotas do servidor
packages/core       usuários, permissões, carteiras, auditoria, configuração
packages/db         esquema, migrações e seed fictício
packages/financeiro
packages/eventos
packages/producao
packages/crm        pode ser desligado sem quebrar os demais
packages/simulador
packages/relatorios
packages/integracoes
packages/ia
```

Cada pacote só conversa com os outros por funções públicas (contrato claro). Exemplo: o CRM chama `eventos.criarEvento()` ao fechar venda; se o CRM estiver desligado, eventos e financeiro seguem funcionando.

- **Segredos:** só em variáveis de ambiente (`.env` local, fora do Git; painel da Vercel e Supabase em produção). O repositório terá apenas `.env.example` sem valores.

---

## 4. Plano por fase

Cada fase termina com: testes rodando, resumo, pendências e parada para aprovação.

| Fase | Entrega | Testes obrigatórios da fase |
|---|---|---|
| 0 | Este documento | — |
| 1 Base e acesso | Monorepo, banco em SP, login com 2FA, papéis e permissão por módulo, carteiras, auditoria imutável, tema claro/escuro, PWA instalável, cadastro de caixas, contas e cartões (só últimos dígitos), seed fictício | Financeiro invisível sem permissão (menu e servidor); carteira isolada entre vendedores; auditoria não pode ser alterada |
| 2 Financeiro | Lançamentos, tipos de despesa (fixa, com prazo, parcelada, balão, por evento, eventual, divisão), pendente de valor, compras no cartão e pagamento de fatura, transferência entre caixas, fluxo de caixa, custo fixo mensal, alertas de orçamento, Configuração, lançamento offline | Fatura sem duplicidade; pendente de valor fora dos totais; cancelamento sem exclusão física; reenvio offline não duplica |
| 3 Eventos e agenda | Eventos verde/amarelo/cinza, agenda dia/semana/mês, dobras, equipe, margem por show, comissão e repasse de quarta | Comissão de 20%; margem e rateio; repasse de quarta; dobra sem alerta (com alerta só em sobreposição real); só verde conta como confirmado |
| 4 Produção | Ficha do evento por seções, status por campo, checklists, anexos, WhatsApp e Waze, versão do grupo e interna, PDF e .docx | Versão do grupo sem cachê; produção só vê shows escalados |
| 5 CRM, contratos e simulador | Ficha do cliente, CNPJ via BrasilAPI, importação de planilha, etiquetas, funil, holds, tabela de cachês, formulário, filtros salvos, busca de dobras, simulador com marcador, contrato por modelo, parcelas a receber, pós-venda | Filtro de 6 meses; telefone normalizado 55+DDD; duplicado por telefone/CNPJ; proposta externa sem custos |
| 6 Importações | System One por arquivo com prévia; Open Finance só após escolha do agregador | Prévia não grava nada; dados da agência bloqueados |
| 7 Relatórios | Diários, semanais, mensais, dívidas, consórcio, PDF/XLSX/CSV, resumo semanal | Vendedor vê só a própria carteira nos relatórios |
| 8 Assistente com IA | Pergunta em português vira filtro, com confirmação | Respeita permissões; envia o mínimo ao modelo; limite mensal |

---

## 5. Modelo de dados (resumo)

Convenções em todas as tabelas: `id` (UUID), `criado_em`, `criado_por`, `atualizado_em`, `atualizado_por`.
Valores: `*_centavos bigint`. Nada do financeiro é apagado: há `status = cancelado` + `motivo_cancelamento`.

### Acesso e auditoria (packages/core)
- **usuario**: nome, e-mail, papel padrão (dono, financeiro, vendedor, produção), ativo, último acesso.
- **permissao_modulo**: usuario, modulo (financeiro, crm, eventos, producao, relatorios), nivel (nenhum, ver, editar).
- **delegacao**: quem concedeu, para quem, o que mudou, quando, revogada_em.
- **dispositivo**: usuario, identificação do aparelho, primeiro acesso (para alerta de aparelho novo).
- **auditoria**: quem, quando, tabela, registro, ação, antes, depois. **Só inserção** (bloqueio de UPDATE/DELETE no banco). Visível só ao administrador.
- **configuracao**: comissão padrão (2000 = 20%), regime tributário, alíquota, limites do marcador (6000 e 5000), dia do repasse.

### Financeiro
- **caixa**: nome (Operacional PJ, Pessoal PF, Reserva empresarial), tipo, regras.
- **conta**: caixa, banco, últimos dígitos.
- **cartao**: caixa, bandeira, últimos 4 dígitos, dia de fechamento, dia de vencimento.
- **categoria** / **subcategoria**: editáveis.
- **despesa_modelo**: tipo (fixa_mensal, fixa_prazo, parcelada, balao_anual, por_evento, eventual), valor (pode ser nulo), dia, início, término, nº de parcelas. Gera os lançamentos.
- **lancamento**: tipo (receita, despesa, transferencia, pagamento_fatura), categoria, subcategoria, descrição, valor_centavos (nulo = **pendente de valor**), competência, vencimento, data de pagamento, caixa, conta **ou** cartão, forma de pagamento (obrigatória), evento, cliente, status (previsto, pago, atrasado, cancelado, pendente_valor), despesa_modelo, parcela nº/total, chave_offline (única), observações.
- **lancamento_divisao**: lancamento, integrante, percentual ou valor.
- **fatura**: cartão, mês de referência, total calculado das compras, status.
- **fatura_compra**: fatura, lancamento (único por compra: uma compra pertence a uma só fatura).
- **Regra da fatura:** a fatura não é lançamento de despesa. O pagamento é um `lancamento` do tipo `pagamento_fatura`, ligado à fatura, que nunca entra em totais de despesa. As compras já contam como despesa individualmente.
- **anexo**: dono (tabela + registro), arquivo no storage, tipo (comprovante, rider, foto, contrato, pdf).
- **etiqueta** + **etiqueta_vinculo**: nome, cor, grupo; usada no financeiro e no CRM.

### Eventos
- **evento**: nome, data, horário de apresentação, cidade, cliente (casa/contratante), cachê_centavos, status (verde, amarelo, cinza), prazo da reserva (amarelo), vendedor, origem (crm, manual, importação).
- **evento_equipe**: evento, usuario ou integrante, função.
- **deslocamento**: evento, tipo, origem, destino, saída, chegada (base para detectar deslocamento impossível em dobras).
- **comissao**: evento, beneficiário, percentual_bp, valor_centavos, data de repasse (quarta-feira), lancamento.
- Dobra não tem tabela própria: é detectada por consulta (mesmo dia). Alerta só com sobreposição de horário ou deslocamento impossível.

### Produção
- **ficha_evento**: evento, pronta_em, última alteração, alterado_por.
- **ficha_secao**: ficha, tipo (cabeçalho, contatos, apresentação, transporte, hospedagem, técnica, emergência, observações), responsável, observações.
- **ficha_campo**: seção, chave, valor, status (confirmado, pendente, nao_se_aplica).
- **ficha_contato**: seção, função, nome, telefone normalizado.
- **checklist_item**: seção, texto, feito, feito_por.
- **ficha_documento**: ficha, versão, tipo (pdf_grupo, docx_interno), link, gerado_em.

### CRM
- **cliente**: nome (único obrigatório), razão social, fantasia, tipo PF/PJ, CNPJ, dados da Receita, endereço, cidade, UF, capacidade, dias de funcionamento, **carteira_vendedor**, cadastrado_por, completude_%, cadastro_incompleto, último show, último contato.
- **cliente_contato**: cliente, responsável, cargo, WhatsApp normalizado (55+DDD+número), e-mail, Instagram.
- **negociacao**: cliente, vendedor, etapa (lead, qualificado, proposta, negociacao, fechado, perdido), valor, temperatura, origem.
- **negociacao_historico**: negociação, etapa, data, usuário.
- **hold**: cliente/negociação, data, validade, alerta_em.
- **filtro_salvo**: usuário, nome, critérios (JSON).
- **contrato_modelo**: arquivo .docx carregado pelo dono, versão.
- **contrato**: evento, modelo, versão, arquivo gerado, data.
- **transferencia_carteira**: cliente, de, para, administrador, motivo, data.
- Parcelas a receber = `lancamento` do tipo receita com status previsto, ligado ao evento.

### Simulador
- **simulacao**: evento ou negociação, origem, destino, segunda cidade, consumo km/l, preço do litro, data de referência, pessoas, cachê, comissão, imposto, rateio, líquido, margem_bp, marcador, alimentação coberta (sim/não).
- **simulacao_item**: simulação, tipo (combustível, pedágio, transporte, alimentação, outros), nome, valor unitário, quantidade, observação.
- **rota_salva** + **rota_pedagio**: praças e valores reutilizáveis.
- **modelo_custo**: itens da aba Outros salvos como modelo.

### Integrações e IA (só estrutura nas fases 6 e 8)
- **importacao**: fonte (system_one), arquivo, status (prévia, confirmada), resumo.
- **importacao_item**: importação, ação (criar, atualizar, ignorar), dados, motivo.
- **ia_uso**: usuário, mês, consultas, tokens.
- Open Finance: tabelas só depois da escolha do agregador (pendência 8).

---

## 6. Pontos em aberto após a releitura do financeiro.md (02/12/2026)

O financeiro.md agora está completo (caixas, cartões, lançamentos, tipos de despesa, despesa sem valor, categorias, repasses, contas a receber, visões, conciliação e Configuração). Restam dúvidas, nenhuma bloqueia a Fase 1:

1. **Repasse de quarta (Fase 3):** qual quarta corresponde a cada show? Exemplo: show no sábado é repassado na quarta seguinte, ou existe uma data de corte? O valor esperado é bruto − 20%?
2. **Imóvel:** financeiro.md traz parcela de R$ 3.750/mês + balão anual em 10 vezes; pendencias.md fala em imóvel de R$ 13.500. São valores diferentes do mesmo imóvel?
3. **Imposto no simulador (Fase 5):** simulador.md desconta imposto pelo regime; financeiro.md diz que a v1 não calcula imposto. Proposta: o simulador usa uma alíquota informada na Configuração, sem cálculo automático.

## 7. Pontos originais da Fase 0 (histórico)

1. **Aprovar o fornecedor**: Supabase + Vercel em São Paulo, ou AWS direto.
2. **financeiro.md parece incompleto.** Ele termina em "Logística: combustível" com um item vazio, e outros arquivos citam seções que não estão lá: "Conciliação e Open Finance", "Configuração", "repasses" e "contas a receber". A regra do **repasse de quarta** (quem recebe, o que entra, qual quarta) não está escrita em nenhum arquivo. Preciso dela antes da Fase 3.
3. **Comissão de 20%**: vai para quem (vendedor interno, agência)? Incide sobre o cachê bruto?
4. Pendências já listadas em pendencias.md continuam abertas (rateio, regime tributário, agregador, modelo de contrato, parecer jurídico). Nenhuma bloqueia a Fase 1.
5. **Pasta do projeto**: esta sessão do Claude Code foi aberta em outra pasta (vazia). Para a Fase 1, abrir a sessão em `Desktop\DJ Boss Sistema` e iniciar um repositório Git.
