# Desenho do multi-tenant

Baseado no schema real (81 tabelas, 17/12/2026). Documento de arquitetura: nenhuma tabela foi alterada ainda.

## Situação hoje

- Não existe noção de organização em nenhuma tabela ou linha de código.
- `usuario.email` é único global e cada pessoa tem **um** `papel` (`dono`, `financeiro`, `vendedor`, `producao`) e **um** perfil.
- `permissao_modulo` tem a chave primária `(usuario_id, modulo)`: é **uma** permissão por módulo por pessoa.
- `caixa` (PJ, PF, Reserva) não pertence a ninguém: o banco é de uma empresa só.
- O acesso é resolvido por `carregarAcesso(db, usuarioId)`, que lê o papel e as permissões dessa pessoa.

## Modelo proposto: organização com participação (membership)

```
organizacao (id, nome, criado_em)
membro_organizacao (organizacao_id, usuario_id, papel, perfil_id, ativo, entrou_em, saiu_em)   PK (organizacao_id, usuario_id)
```

- Uma **organização** é a agência (ou uma empresa do artista).
- Uma **pessoa** (`usuario`) pode ter várias participações, cada uma com papel e perfil próprios.
- O papel e o perfil saem de `usuario` e passam para `membro_organizacao`. A tabela `usuario` fica só com a identidade (nome, e-mail, `auth_id`).
- `permissao_modulo` passa a ter `organizacao_id` na chave: `(organizacao_id, usuario_id, modulo)`.
- `acesso` ganha `organizacaoId` e `carregarAcesso(db, usuarioId, organizacaoId)`.

## Dados que pertencem à organização

Diretamente: `caixa`, `conta`, `cartao`, `categoria`, `subcategoria`, `centro_custo`, `cliente`, `evento`, `pessoa` (equipe e artistas), `contrato`, `conexao_bancaria`, `solicitacao_conexao`, `perfil_acesso`, `modelo_*`, `configuracao` (por chave), `meta`, `etiqueta`, `funcao`, `grupo_pessoa`.

Indiretamente, pela cadeia: `lancamento` (caixa), `transacao_bancaria` (conexão), `negociacao` (cliente), `ficha` (evento), `auditoria` (já guarda o ator; passa a guardar também a organização).

**Exceção deliberada:** `usuario` e as preferências pessoais (`preferencia`) continuam globais: a mesma pessoa é a mesma identidade em todas as organizações.

## Isolamento

- Toda consulta de negócio recebe a organização ativa da sessão e filtra por ela no banco (não em memória).
- RLS continua deny-all para a API pública; o isolamento por organização é aplicado no servidor do app, com teste positivo (organização A não lê dados de B).
- Nenhuma decisão de acesso no frontend.

## Plano de migração em etapas reversíveis

1. **Estrutura** (aditiva): criar `organizacao` e `membro_organizacao`; criar a organização "DJ BOSS" e a participação do dono a partir do `usuario` atual. Nada quebra.
2. **Permissões:** adicionar `organizacao_id` em `permissao_modulo` e `perfil_acesso` (nullable primeiro), preencher com a organização criada, ajustar as chaves. `carregarAcesso` aceita a organização opcionalmente (padrão: a existente).
3. **Dados de negócio, por tabela:** adicionar `organizacao_id` nullable, preencher, filtro nas consultas, depois `NOT NULL`. Uma migração por domínio (financeiro, CRM, eventos, produção), com testes em cada uma.
4. **Telas:** seletor de organização ativa e convite/associação de pessoas.
5. **Limpeza:** remover `papel`/`perfil_id` de `usuario` quando tudo usar `membro_organizacao`.

Cada etapa é um commit próprio, com a suíte inteira passando.

## Riscos

- É a maior mudança estrutural do projeto: sem a etapa 2 completa, `carregarAcesso` poderia negar tudo se um usuário não tiver participação. A etapa 1 preenche todas as participações antes de mudar a leitura.
- As migrações 0048 a 0051 ainda não foram aplicadas no banco de produção; o multi-tenant deve ser aplicado depois delas.
- Testar organização A × B só é possível de verdade com duas organizações de teste criadas no banco de teste.
