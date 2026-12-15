# Plano — Pagamento de Funcionário + Cadastro de Empresário/Sócio

**DJ Boss Sistema · Christian André (DJ Boss) · PT-BR**

Este plano propõe duas entregas ligadas, seguindo as regras de fases.md: **não decidir sozinho o que depender do dono** — itens marcados "precisa decidir" vão para `pendencias.md` e só se implementam depois da resposta do dono.

---

## 1. Contexto do que já existe (não duplica)

| Recurso | Onde está | Como se reusa |
|---|---|---|
| Cadastro de pessoas (nome, CPF, RG, nascimento, e-mail, WhatsApp, endereço, emergência, Pix, observações, foto) | `packages/core/src/pessoas.ts`, `schema.ts` tabela `pessoa` | O funcionário é uma `pessoa` com `funcaoId`. Não se cria cadastro paralelo. |
| Funções da equipe (Ghost producer, Filmmaker, Integrante da equipe, Marketing...) | `schema.ts` tabela `funcao` + `packages/financeiro/src/categorias.ts` (`garantirSubcategoriaDaFuncao`) | Cada vira subcategoria de "Equipe" (PJ, despesa). |
| Salário recorrente | `packages/financeiro/src/recorrentes.ts` (`despesaModelo` tipo `fixa_mensal`) | Modelo gera lançamentos todo mês no caixa PJ, categoria Equipe, subcategoria da função. |
| Adiantamento de viagem/show | `packages/financeiro/src/adiantamentos.ts` (`criarAdiantamento`, `lancarGastoDoAdiantamento`, `acertarAdiantamento`, `situacaoDoAdiantamento`) | Dinheiro entregue ao funcionário não é despesa; os gastos são despesas em dinheiro ligadas ao adiantamento. |
| Acerto de adiantamento | mesma tabela `adiantamento` (`acertoTipo`, `acertoValorCentavos`, `acertoContaId`, `acertadoEm`) | Sobra devolvida ou complemento a pagar. |
| Reembolso de despesa paga pelo próprio bolso | `packages/financeiro/src/reembolsos.ts` (`aReembolsar`, `reembolsar`) | Para funcionários que pagam do bolso. |
| DRE para investidor | `packages/relatorios/src/dre-investidor.ts` | Já existe o cálculo completo (12 meses, este ano × ano passado, PDF/planilha). |
| Categorias do sistema | `CATEGORIAS_DO_SISTEMA` inclui "Equipe" | A categoria "Equipe" já é protegida de junção. |

---

## 2. Entrega A — Aba "Pagamento de Funcionário" no Financeiro

### O que é (decisão proposta, sem dependência do dono)
Uma nova aba no Financeiro, grupo **Lançar** (mesmo grupo de "Adiantamentos"), que lista os funcionários ativos, mostra o salário do mês (valor do modelo recorrente, se já foi lançado e se foi pago), permite lançar o salário do mês, informar o valor se ainda não tem, ver adiantamentos em aberto e pagar/acertar, e pagar reembolsos de funcionários.

### Por que não é um sistema paralelo
O pagamento de funcionário **é um lançamento de despesa normal** (tipo `despesa`, categoria "Equipe", subcategoria da função, caixa PJ), gerado pelo modelo recorrente existente. A aba só organiza a visão por pessoa e acelera as ações repetitivas do mês.

### Novas funções de serviço (packages/financeiro/src/pagamento-funcionario.ts)
| Função | O que faz |
|---|---|
| `listarFuncionariosParaPagamento` | Pessoas ativas com função, Pix, valor padrão da função e salário do mês (modelo `fixa_mensal` ativo da pessoa, se houver), mais adiantamentos em aberto e reembolsos pendentes. |
| `criarSalarioDoMes` | Garante o modelo recorrente do funcionário (subcategoria da função via `garantirSubcategoriaDaFuncao`) e lança o salário do mês vigente no caixa PJ, categoria Equipe. Único por mês via índice `despesaModeloId` + `competencia`. |
| `informarValorSalario` | Informa o valor de um lançamento de salário pendente (reusa `informarValor` de lancamentos.ts). |
| `pagarSalario` | Marca o lançamento de salário como pago (reusa `marcarComoPago`). |
| `liquidarAdiantamento` | Aplica acerto (devolução/complemento) ao adiantamento. |

### Tela (apps/web/src/app/(app)/financeiro/pagamento-funcionario/page.tsx)
- Lista por funcionário: nome, função, salário do mês (R$), status (previsto/pago/pendente de valor), botões "Informar valor", "Pagar salário", "Ver adiantamentos", "Reembolsos".
- Botão "Lançar salários do mês" (cria os modelos e lançamentos em falta, um por funcionário com modelo ativo).

### Navegação
- Adicionar à aba `pagamento-funcionario` em `ABAS_FINANCEIRO` (apps/web/src/app/(app)/financeiro/abas.ts) e em `GRUPOS_FINANCEIRO` grupo `lancar` (sub-nav-agrupado.tsx), texto "Pagamento de funcionário".

---

## 3. Entrega B — Cadastro de Empresário/Sócio (planejamento, depende do dono)

O dono quer um cadastro de empresário/sócio com investimento e participação (50% da carreira do artista). Antes de tocar código, **precisa decidir**:

1. O empresário/sócio é cadastrado como uma `pessoa` normal (com `funcaoId` "Sócio/Empresário") ou numa tabela própria?
2. O que entra no "investimento": valor em dinheiro, bens (equipamento, veículo), ou ambos? Como se registra bens?
3. A participação é fixa em percentual (ex.: 50%) ou muda com novos aporte?
4. O "50% da carreira" se aplica a quê exatamente: cachê líquido, lucro após custos fixos, receita bruta?
5. Há sócios diferentes com percentuais diferentes, ou só um sócio fixo?
6. Como se paga a participação: distribuição mensal (pró-labore de sócio), distribuição anual, ou desconto direto no pagamento do show?

### O que já existe e serve como base (sem decidir nada)
- `funcao` pode receber "Sócio/Empresário" como função (valor padrão em centavos opcional).
- `pessoa` já tem `pix`, `observacoes`, `endereco`, `fotoCaminho` — suficiente para uma ficha de sócio simples.
- DRE para investidor já calcula receita, custos, despesas operacionais e resultado por mês/ano (packages/relatorios/src/dre-investidor.ts).
- Lançamentos já guardam `criadoPor` (quem fez e quando) e nunca são apagados fisicamente (lixeira) — auditoria preservada.

### O que seria necessário decidir antes de implementar (vai para pendencias.md)
- Tabela nova `socio` ou reuso de `pessoa` + `funcao`?
- Campos: `valorInvestidoCentavos`, `percentualParticipacaoBp` (pontos-base, ex. 5000 = 50%), `dataEntrada`, `ativo`, `tipoParticipacao` (fixo/variável).
- Se há distribuição automática de lucro: como se lança (lançamento tipo `despesa` ou `transferencia`, categoria a definir), em que caixa, com que frequência.
- Como o DRE para investidor já existente se relaciona com o sócio cadastrado (mesmo relatório ou relatório novo por sócio?).

---

## 4. Decisões já tomadas (não reabrir)

| Item | Decisão | Fonte |
|---|---|---|
| Valores em centavos (inteiros) ou decimal exato. Nunca float. | Todas as funções usam centavos. | CLAUDE.md |
| Não guardar senhas, chaves de API, tokens ou cartões no código | Pix fica em `observacoes`/`pix` da pessoa; nenhuma chave aqui. | CLAUDE.md |
| Nunca dados reais no desenvolvimento | Exemplos fictícios em qualquer tela nova. | CLAUDE.md |
| Auditoria: todo lançamento guarda quem fez e quando; nada é apagado fisicamente | Reuso de `lancamento`, `pessoa`, `despesaModelo` com campos de auditoria e lixeira. | CLAUDE.md |
| Vendedor nunca acessa Financeiro | A nova aba exige a permissão `financeiro: editar/ver` — vendedor bloqueado. | pendencias.md item 35 |
| Categorias do sistema não se juntam a outras | "Equipe" já está em `CATEGORIAS_DO_SISTEMA`. | categorias.ts |
| Datas: DD/MM - Nome do show | Qualquer lista/card nova segue este formato. | CLAUDE.md |

---

## 5. Etapas de implementação (Entrega A)

1. **Criar `packages/financeiro/src/pagamento-funcionario.ts`** com as 5 funções acima, seguindo o padrão de `reembolsos.ts` / `adiantamentos.ts` (zod + `executarComo` + `exigir(acesso, 'financeiro', 'editar')`).
2. **Exportar em `packages/financeiro/src/index.ts`**.
3. **Adicionar aba** `pagamento-funcionario` em `ABAS_FINANCEIRO` e no grupo `lancar` de `GRUPOS_FINANCEIRO`.
4. **Criar tela** `apps/web/src/app/(app)/financeiro/pagamento-funcionario/page.tsx` com a lista de funcionários e ações do mês.
5. **Rodar testes** do pacote financeiro e da web; verificar build.
6. **Resumir o que foi feito, listar pendências e parar para aprovação** (regra de fases.md).

---

## 6. Pendências a registrar em pendencias.md (para o dono decidir)

Os itens da Entrega B (sócio/empresário) não podem ser implementados sem essas respostas. Proposta de texto para `pendencias.md`:

> **Cadastro de Empresário/Sócio (Bloco B / novo domínio):**
> - O sócio é uma `pessoa` com função "Sócio/Empresário" ou tabela própria?
> - O investimento aceita somente dinheiro ou também bens (equipamento, veículo)? Como se registra bens?
> - A participação é fixa em percentual (ex.: 50%) ou muda com novos aportes?
> - O "50% da carreira" incide sobre o que: cachê líquido, lucro após custos fixos ou receita bruta?
> - Pode haver vários sócios com percentuais diferentes, ou só um?
> - Como se paga a participação: distribuição mensal (pró-labore de sócio), anual, ou desconto direto no cachê do show?
> - O DRE para investidor existente já serve para o sócio, ou precisa de um relatório por sócio?

---

## 7. O que NÃO entra nesta entrega

- Não se cria tabela de "holerite" ou "folha de pagamento" paralela (o salário é lançamento de despesa).
- Não se cria mecanismo automático de distribuição de lucro a sócios (depende das respostas do dono acima).
- Não se mexe no DRE existente nem em nenhuma aba atual.
- Não se altera `pendencias.md` sem a resposta do dono (os itens acima são apenas o rascunho do que perguntar).

---

**Próximo passo:** apresentar este plano ao dono, pedir aprovação da Entrega A e as respostas dos itens da Entrega B. Com a aprovação, começa a codificação da etapa 1.
