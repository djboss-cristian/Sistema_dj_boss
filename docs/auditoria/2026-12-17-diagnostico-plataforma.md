# Diagnóstico da plataforma musical (Fase 1 da auditoria)

Data: 17/12/2026 · Base: código em `bloco-c-extras`, 81 tabelas, 9 pacotes de domínio, 83 telas, 22 rotas de API, 112 arquivos de teste (1156 testes passando), 47 migrações.

Classificação: **Funcional** · **Parcial** · **Interface sem integração** · **Com problema** · **Inexistente** · **Refatorar** · **Preservar**

## 1. Inventário por área pedida

| # | Área | Estado | O que existe (real) | Lacuna |
|---|---|---|---|---|
| 1 | CRM comercial | Funcional a Preservar | `cliente`, `clienteContato`, `negociacao`, `negociacaoHistorico`, `hold`, `etiqueta`, funil, carteiras, filtros salvos, pós-venda, reativação (`packages/crm`) | — |
| 2 | Gestão de artistas e agências | Parcial | `pessoa` com `tipoPessoa` (artista/vendedor/equipe/sócio), `regimeTributario`, `percentualAgenciaBp`, `evento.artistaId` (migração 0044) | Sem cadastro próprio de agência, sem telas de seleção de artista ativo |
| 3 | Empresários, vendedores, equipes | Parcial | `pessoa.tipoPessoa`, `usuario` com papel, `comissaoVendedor`, `metaVendedor`, perfis de acesso | Empresário não é um relacionamento com vigência; é só um tipo de pessoa |
| 4 | Venda de shows | Funcional a Preservar | `negociacao`, `hold`, `cachês`, `evento`, `contrato`, `eventoParcela` | Vários representantes por artista com condições e períodos distintos não existem |
| 5 | Contratos e comissões | Funcional | `contrato`, `modeloContrato`, `comissaoVendedor`, `comissaoVenda`, `repasse`, `acertoShow`, recibo do show | Comissão de agência por contrato existe em `percentualAgenciaBp`, mas falta repasse formalizado por contrato |
| 6 | Produção e operação | Funcional a Preservar | Ficha com seções, campos configuráveis, checklists, anexos, contatos, PDF, DOCX, roteiro, link do grupo | Modelos de checklist por organização (depende de multi-tenant) |
| 7 | Gestão financeira | Funcional a Preservar | `caixa` (PJ/PF/reserva), `conta`, `cartao`, `lancamento`, `fatura`, `cupom`, `adiantamento`, `orcamento`, `centroCusto`, `lancamentoRateio`, `dre`, conciliação, junção bancária (Bloco A/B) | Sem entidades separadas para empréstimo, aporte, devolução de capital, distribuição de resultados (hoje são categorias de lançamento) |
| 8 | Participações, investimentos e direitos | Inexistente (além de `percentualAgenciaBp`) | Só o percentual da agência no artista e o repasse | Falta `participacao` (sócio/econômica/por fonte/por projeto) com base de cálculo, vigência, contrato, recuperação de capital, histórico |
| 9 | Receitas musicais e royalties | Inexistente | Nada específico | Faltam fontes de receita, catálogo, músicas, contratos de royalties, distribuição e relatórios por fonte |
| 10 | Open Finance | Parcial | `conexaoBancaria` (provedor, escopo, idExterno, consentimento), `transacaoBancaria`, `juncao`, adaptadores Pluggy/Inter/Sicredi/OFX/CSV, sincronização diária | Sem widget de conexão pelo usuário, sem política PF/PJ por titular, sem solicitação/aprovação de conexões extras, sem painel admin. Só a Pluggy está integrada |
| 11 | Organizações, usuários e permissões | Parcial | `usuario`, `perfilAcesso`, `permissaoModulo`, `delegacao`, `dispositivo`, 2FA, carteiras, escopo PJ/PF | **Não há multi-tenant**: nenhuma tabela ou código tem organização. É um único banco para uma empresa |
| 12 | Configurações | Funcional a Preservar | `configuracao` (chave/valor), `configuracao_secoes`, `preferencia`, `regraCategoria`, `perfilAcesso`, modelos de documento e mensagem | Configuração em nível de organização/artista/contrato não existe |
| 13 | Relatórios e dashboards | Funcional a Preservar | `packages/relatorios`, DRE, comercial, shows, semana, mês a mês, previsão, dívidas, consórcio, exportações, painel com widgets | Falta relatório por fonte de receita e por participante
| 14 | Auditoria, segurança e histórico | Funcional a Preservar | `auditoria` imutável com gatilhos, registro de negações, RLS deny-all testado como `authenticated`, lixeira com prazo, aparelhos revogáveis, bloqueio de sessão, segredo cron em tempo constante | Sem alerta ativo de negações repetidas; auditoria sem retenção definida |

## 2. Modelo de dados atual (resumo)

- **Multi-tenant:** não existe. Tudo fica num banco único, sem isolamento por organização.
- **Papéis:** `dono`, `financeiro`, `vendedor`, `producao`, + perfis de acesso com níveis por módulo (`nenhum`, `ver`, `editar`) e escopo financeiro PJ/PF.
- **Artista:** é uma linha em `pessoa`. Eventos apontam para ela por `artista_id`.
- **Finanças:** um caixa PJ único da agência, um PF, um de reserva; lançamentos com categoria, centro de custo e rateio.
- **Bancos:** conexões são registradas manualmente pelo sistema; o titular não conecta a própria conta.
- **IA:** um provedor só (Anthropic SDK), encapsulado em `packages/assistente`.

## 3. Problemas e riscos encontrados

1. **Multi-tenant ausente (alto).** Toda a área 4 do pedido (isolamento por organização) não existe hoje. É a maior mudança estrutural e afeta quase todas as tabelas. Exige migração grande, portanto precisa de aprovação antes.
2. **Participações e royalties (alto).** Não há modelo para investidores, sócios e direitos de receita; hoje só há percentual da agência no artista. Implementar sem desenhar o modelo pode criar retrabalho.
3. **Open Finance só com a Pluggy (médio).** Há um enum de provedor, mas só a Pluggy está implementada; a camada de abstração existe parcialmente (`conexaoBancaria.provedor`), mas as regras financeiras ainda dependem do formato da Pluggy.
4. **Política de conexões PF/PJ (médio).** Nenhum controle de limite de conexões existe; `conexaoBancaria` não distingue titular.
5. **Provedor único de IA (baixo).** Se quiser trocar de modelo depois, precisa refatorar `packages/assistente`.
6. **Entidades financeiras misturadas (médio).** Empréstimo, aporte e distribuição hoje são categorias de lançamento, não tipos distintos; isso dificulta relatórios de participações.
7. **Snapshots do Drizzle desatualizados (médio).** O próximo `db:generate` pode calcular diff errado.

## 4. O que deve ser preservado

CRM, produção, financeiro operacional, relatórios, auditoria, permissões e 2FA, PWA, links públicos por token. São funcionais, testados e passaram na auditoria de autorização.

## 5. Plano por fases (minha proposta, ajustada ao que existe)

**FASE 1 — Auditoria:** este documento (feita).

**FASE 2 — Preparação arquitetural:** regenerar snapshots do Drizzle; documentar o modelo atual; definir o desenho de `organizacao` e `membro_organizacao` antes de migrar qualquer tabela.

**FASE 3 — Política PF/PJ de conexões:** adicionar titular e entidade à `conexaoBancaria`; padrão de 1 PF + 1 PJ por titular; testes. É aditiva e de baixo risco.

**FASE 4 — Solicitações e aprovações:** tabela `solicitacao_conexao`, fluxo no app e recusa/aprovação pelo admin (exigir 2FA na aprovação, seguindo a regra existente para ações sensíveis).

**FASE 5 — Painel admin e e-mail:** painel de Open Finance com contadores, filtros e histórico; e-mail com link para área autenticada (nunca aprovar pelo link).

**FASE 6 a 8 — Provedor, sincronização e conciliação:** camada de adaptadores (Pluggy primeiro), idempotência por `idExterno`, webhooks com assinatura, integração ao financeiro. Depende de chaves reais.

**FASE 9 a 10 — Testes e documentação:** os 28 cenários simulados; atualizar docs/fases.

**Trabalho maior, para aprovação separada (multi-tenant, participações, royalties):** desenho e migração em etapas, cada uma reversível.

## 6. Pendências que dependem de decisão

- Multi-tenant: migrar agora (grande impacto) ou depois que a base estiver em uso real?
- Participações: modelo de sócio/econômica por fonte/projeto — confirmar as bases de cálculo.
- Open Finance: contratar RPG Connecta para teste ou seguir com a Pluggy?
- IA: manter só Anthropic por enquanto?

## 7. Estado verificado

- `npm test`: 1156 testes passando (17/12/2026).
- `npm run typecheck`: limpo.

## 8. Atualização: fases 3 a 10 do comando mestre

Implementado depois deste diagnóstico (documento do módulo em `docs/produto/open-finance.md`):

- **Política por titular** (migração 0048): 1 conexão PF + 1 PJ por titular, extras só com liberação, duplicidade recusada.
- **Solicitação e aprovação** (migração 0049): pedido com justificativa, decisão do administrador com 2FA, validade, revogação, auditoria; autoaprovação e decisão dupla recusadas.
- **Painel administrativo e aviso por e-mail**: contadores, por provedor, custo estimado; o e-mail só aponta para a área autenticada.
- **Adaptadores de provedor**: modelo interno único, com Pluggy, Inter PJ, Sicredi PJ, OFX e CSV; provedor desconhecido falha alto.
- **Retentativa controlada** na busca (5 testes).
- **Resumo bancário integrado** ao financeiro (3 testes).
- **Cenários de segurança e integridade** (8 testes).

Ainda pendente: webhooks reais, widget de conexão, envio de e-mail, e a prova com as chaves da Pluggy. Os cenários de multi-tenant, participações e royalties continuam esperando essas funcionalidades.
- Migrações: 47 aplicadas no banco de desenvolvimento; 0046/0047 ainda não aplicadas no de produção.
