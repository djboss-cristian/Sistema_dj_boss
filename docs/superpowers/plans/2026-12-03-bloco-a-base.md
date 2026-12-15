# Bloco A, "Pronto para uso real": base, dados limpos, financeiro, agenda e produção. Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deixar o DJ Boss pronto para o dono migrar os dados reais. O plano entrega:
- pessoas e acessos configuráveis;
- configurações por seção, sem exemplos e com data de início;
- lixeira;
- a base do financeiro (categorias, centros de custo, rateio, cartões, explorar gastos);
- a regra cachê × ajuda de custo com comissão editável;
- agenda em cascata;
- equipe adicional;
- produção por mês, com a barra de progresso.

**Architecture:**
- Regras e acesso ao banco ficam nos pacotes `packages/*`, com testes em PGlite; as telas ficam em `apps/web` (Next.js, server actions).
- Cada regra nova é uma função pura testada mais uma função de banco que chama `exigir(...)` no servidor.
- Migrações SQL são aditivas (0025 em diante), com gatilho `auditar()` e RLS em toda tabela nova.

**Tech Stack:** npm workspaces, TypeScript, Drizzle ORM, Postgres (Supabase), Vitest + PGlite (`criarBancoDeTeste`), Next.js 16, Tailwind 4, zod.

**Spec:** `fase-pronto-para-uso-real.md` (seções 1 a 5; detalhes técnicos em `checkup-uso-real.md`).

## Global Constraints
- **Idioma e formatos:**
  - texto da interface em pt-BR, frases curtas e voz ativa;
  - datas `AAAA-MM-DD` no código e "DD/MM" na tela;
  - dinheiro em centavos inteiros;
  - percentual em pontos-base (2000 = 20%).
- **Migrações:**
  - aditivas, sem remover coluna, tabela ou valor de enum;
  - toda tabela nova recebe `ENABLE ROW LEVEL SECURITY` e o gatilho `AFTER INSERT OR UPDATE OR DELETE ... EXECUTE FUNCTION auditar()`;
  - toda migração termina com o bloco "RLS em todas as tabelas" de `0024_fresh_morg.sql`.
- **Acesso:**
  - toda função de escrita ou leitura chama `exigir` / `exigirAdministrador` no servidor;
  - o vendedor nunca tem Financeiro nem Relatórios financeiros: vale na regra, na gravação e no gatilho `permissao_vendedor_sem_financeiro`.
- **Dados e segredos:**
  - nunca usar dados reais em testes, seed ou navegador; só dados fictícios;
  - nunca colocar senha, chave ou número de cartão no código;
  - CPF e RG só de pessoas cadastradas, mascarados para quem não é administrador nem tem Produção ≥ editar.
- **Banco:**
  - não trocar o `DATABASE_URL` para a porta 5432;
  - não imprimir `.env.local` nem `.env.producao.local`.
- **Commits:**
  - `git add` com caminhos explícitos;
  - mensagem por arquivo (`git commit -F`), terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`;
  - nunca commitar `AGENTS.md`, `.claude/` ou `rascunhos/`;
  - `apps/web/src/app/(app)/page.tsx` tem mudança alheia não commitada: não incluir nos commits deste bloco, salvo nas linhas que este plano altera, e só depois de conferir o diff.
- **Comandos:**
  - no Bash, antes do npm: `export PATH="$PATH:/c/Program Files/nodejs"`;
  - testes: `npx vitest run <arquivo>`;
  - verificação geral: `npm test`, `npm run typecheck`, `npm run build`.

## Review Focus
1. **Ajuda de custo maior que a última parcela** (show de 9.000 em 3× de 3.000 com ajuda de 3.500): erro claro ao salvar, nunca uma comissão negativa. *Teste na Task 20.*
2. **Perfil personalizado com base "vendedor"** recebendo Financeiro ou Relatórios financeiros por ajuste fino: recusado na regra e no banco. *Teste na Task 5.*
3. **Registro na lixeira** nunca entra em saldo, fluxo, margem, DRE, relatório ou lista. *Teste na Task 13, um por consulta de soma.*
4. **Centavos do rateio:** R$ 100,00 em 3 vira 33,34 + 33,33 + 33,33, e a soma sempre bate. *Teste na Task 17.*
5. **Parcela marcada "recebida antes do controle"** não entra no caixa, mesmo se a data de início mudar depois, e desmarcar não duplica o lançamento. *Teste na Task 12.*

---

## Parte A1. Pessoas e acessos

### Task 1: Tabelas de pessoas, grupos e funções

**Files:**
- Create: `packages/db/migrations/0025_pessoas.sql`
- Modify: `packages/db/src/schema.ts` (bloco novo "Pessoas", depois de `configuracao`)
- Modify: `packages/db/migrations/meta/_journal.json` (via `npm run db:generate`, depois ajustar o SQL à mão)
- Test: `packages/db/src/rls.test.ts` (a lista de tabelas com RLS inclui as novas)

**Interfaces:**
- Produces:
  - `grupoPessoa`: id, nome, ordem int, arquivado bool, criadoEm.
  - `funcao`: id, nome unique, valorPadraoCentavos null, arquivado, criadoEm.
  - `pessoa`:
    - id;
    - `nomeCompleto` not null;
    - `nomeArtistico`;
    - `funcaoId` → funcao;
    - `grupoId` → grupoPessoa;
    - `cpf` varchar(11), com check `^[0-9]{11}$`;
    - `rg`;
    - `nascimento` date;
    - `email`;
    - `whatsapp` varchar(13), com o mesmo check de telefone de `ficha_contato`;
    - `endereco`;
    - `emergenciaNome`;
    - `emergenciaTelefone`;
    - `pix`;
    - `observacoes`;
    - `fotoCaminho`;
    - `usuarioId` unique → usuario;
    - `apagadoEm`, `apagadoPor`;
    - `criadoPor`, `criadoEm`.
  - Migração de dados: cada `usuario` existente ganha uma `pessoa` (`nomeCompleto` = nome, `email`, `usuarioId`).
  - Grupos iniciais, criados por `garantirConfiguracaoInicial`: Artistas, Vendedores, Equipe técnica, Dançarinas, Produção.

- [ ] Escrever o teste `tabelas de pessoas têm RLS e auditoria` (insert em `pessoa` gera linha em `auditoria`).
- [ ] Rodar `npx vitest run packages/db/src/rls.test.ts` e confirmar FAIL (tabela não existe).
- [ ] Escrever schema e migração 0025.
- [ ] Rodar o teste e confirmar PASS.
- [ ] Commit "Pessoas: tabelas de pessoas, grupos e funções".

### Task 2: Cadastro de pessoas (regras)

**Files:**
- Create: `packages/core/src/pessoas.ts`, `packages/core/src/pessoas.test.ts`
- Modify: `packages/core/src/formatos.ts` (`cpfValido`, `mascararCpf`, `nomesDoUsuario`), `packages/core/src/index.ts`

**Interfaces:**
- Produces:
  - `cpfValido(cpf: string): boolean`: 11 dígitos, com verificadores; `'00000000000'` é inválido.
  - `mascararCpf(cpf: string): string`: `'***.456.789-**'`.
  - `nomesDoUsuario(nomeCompleto: string): { curto: string; menu: string; completo: string }`.
  - `CAMPOS_FICHA_COMPLETA = ['nomeCompleto','cpf','nascimento','email','whatsapp','endereco'] as const` (decisão minha).
  - `camposFaltando(p: Pessoa): string[]`: rótulos em pt-BR.
  - `esquemaPessoa` (zod: CPF válido, e-mail, WhatsApp normalizado `55+DDD+número`).
  - `criarPessoa(db, a, dados): Promise<string>` e `editarPessoa(db, a, id, dados): Promise<void>`: exigem `producao` editar ou administrador.
  - `listarPessoas(db, a, f: { grupoId?: string; busca?: string }): Promise<PessoaNaLista[]>`.
    - `PessoaNaLista` = { id, nomeCompleto, nomeArtistico, funcao, grupoId, temAcesso, completa, cpf (mascarado conforme acesso), email, whatsapp }.
  - `obterPessoa(db, a, id)`.
  - `moverPessoa(db, a, id, grupoId)`.

- [ ] Testes:
  - `nomesDoUsuario('Christian Ricardo André')` → `{ curto: 'Christian', menu: 'Christian R. André', completo: 'Christian Ricardo André' }`;
  - um nome só → os três iguais;
  - `cpfValido` aceita um CPF fictício válido gerado no teste e recusa dígito errado e sequência repetida;
  - `camposFaltando` de uma pessoa só com nome → 5 rótulos;
  - `listarPessoas` como usuário de Produção "ver" devolve CPF mascarado; como administrador, completo;
  - vendedor sem Produção → `AcessoNegado`.
- [ ] Ver falhar, implementar, ver passar.
- [ ] Commit.

### Task 3: Grupos e funções (regras)

**Files:**
- Create: `packages/core/src/grupos.ts`, `packages/core/src/grupos.test.ts`

**Interfaces:**
- Produces:
  - `criarGrupo(db, a, nome): Promise<string>`;
  - `renomearGrupo(db, a, id, nome)`;
  - `moverGrupo(db, a, id, 'subir'|'descer')`;
  - `arquivarGrupo(db, a, id)`: só se vazio, senão erro "Mova as pessoas antes";
  - `listarGrupos(db, a)`;
  - `criarFuncao(db, a, nome, valorPadraoCentavos?)`;
  - `editarFuncao(db, a, id, { nome?, valorPadraoCentavos? })`;
  - `arquivarFuncao(db, a, id)`;
  - `listarFuncoes(db, a)`.
- Todas exigem administrador, menos as `listar*`, que exigem `producao` ver.

- [ ] Testes:
  - criar, renomear e reordenar;
  - arquivar grupo com pessoa → erro;
  - função com nome repetido (ignorando maiúsculas) → erro "Essa função já existe".
- [ ] Ver falhar, implementar, ver passar.
- [ ] Commit.

### Task 4: Tela Pessoas

**Files:**
- Create: `apps/web/src/app/(app)/pessoas/page.tsx`, `pessoas/[id]/page.tsx`, `pessoas/nova/page.tsx`, `pessoas/acoes.ts`, `pessoas/componentes.tsx`
- Modify: `apps/web/src/components/menu.tsx` (item "Pessoas", visível com `producao` ver ou administrador), `packages/core/src/acesso.ts` (`ItemMenu` ganha `'pessoas'`)

**Interfaces:**
- Consumes: Tasks 2 e 3.

**Passos:**
- [ ] Lista por grupo, com abas por grupo e "Todos".
- [ ] Busca por nome.
- [ ] Chip "Sem acesso" ou "Com acesso", e chip "Ficha incompleta" com os campos que faltam.
- [ ] Mover de grupo pelo seletor "Mover para"; arrastar é um extra, com o seletor como caminho acessível.
- [ ] Ficha em formulário único com as seções Identificação, Contato, Pagamento e Observações. A foto vai para o bucket privado existente, com URL assinada de 60 s, no mesmo padrão dos anexos.
- [ ] Verificar no navegador interno com dados fictícios, em 375 px e no desktop.
- [ ] Commit.

### Task 5: Perfis de acesso e Relatórios financeiros

**Files:**
- Create: `packages/db/migrations/0026_perfis_acesso.sql`, `packages/core/src/perfis.ts`, `packages/core/src/perfis.test.ts`
- Modify: `packages/db/src/schema.ts`, `packages/core/src/acesso.ts`, telas de relatórios financeiros em `apps/web/src/app/(app)/relatorios/**`, `apps/web/src/app/(app)/usuarios/**`

**Interfaces:**
- Produces:
  - Valor de enum novo: `modulo` ganha `'relatorios_financeiros'` (`ALTER TYPE ... ADD VALUE`, em uma migração própria antes do uso).
  - Tabela `perfil_acesso`:
    - id;
    - nome unique;
    - `base` papel (financeiro | vendedor | producao): define as travas;
    - `niveis` jsonb `Record<Modulo, Nivel>`;
    - arquivado;
    - criadoEm.
  - Colunas novas em `usuario`: `perfilId` → perfil_acesso (null) e `permissoesAjustadas` bool default false.
  - O gatilho `permissao_vendedor_sem_financeiro` passa a recusar também `relatorios_financeiros` para o vendedor.
  - Migração de dados:
    - cria os perfis "Financeiro", "Vendedor" e "Produção" a partir de `PERMISSOES_PADRAO`;
    - liga cada usuário ao perfil do seu papel;
    - dá `relatorios_financeiros` = nível atual de `relatorios` a quem tem `financeiro` ≥ ver.
  - Em `acesso.ts`:
    - `Modulo` inclui `'relatorios_financeiros'`; `MODULOS` atualizado;
    - `NOMES_MODULO`: relatorios → "Relatórios comerciais"; relatorios_financeiros → "Relatórios financeiros"; eventos → "Agenda";
    - `podeVerRelatorioFinanceiro(a: Acesso): boolean` = `tem(a,'relatorios_financeiros','ver') && tem(a,'financeiro','ver')`.
  - Em `perfis.ts`:
    - `criarPerfil(db, a, { nome, base, niveis })`;
    - `editarPerfil(db, a, id, dados)`: reaplica nos usuários com `permissoesAjustadas = false`;
    - `aplicarPerfil(db, a, usuarioId, perfilId)`: grava `permissao_modulo` e zera `permissoesAjustadas`;
    - `ajustarPermissao(db, a, usuarioId, modulo, nivel)`: liga `permissoesAjustadas`;
    - `listarPerfis(db, a)`.
- Consumes: `carregarAcesso`, gatilho de delegação existente.

- [ ] Testes:
  - perfil "Filmmaker" com base produção e `{producao:'ver'}` aplicado → o acesso tem só Produção ver;
  - editar o perfil muda quem não foi ajustado e preserva quem foi;
  - **perfil com base vendedor e `financeiro:'ver'` → erro na regra; inserção direta em `permissao_modulo` → erro do gatilho;**
  - `podeVerRelatorioFinanceiro` false para quem tem Relatórios financeiros sem Financeiro.
- [ ] Ver falhar, implementar, ver passar.
- [ ] Trocar as checagens das telas e exportações financeiras de relatórios (DRE, contador, extrato) para `podeVerRelatorioFinanceiro`. Fazer grep de `'relatorios'` em `apps/web/src` e decidir, caso a caso, se é comercial ou financeiro.
- [ ] Tela Usuários: editor de perfis (tabela área × nenhum/ver/editar) e, na pessoa, "Perfil" mais "Ajustar só para esta pessoa".
- [ ] Commit.

### Task 6: Dar acesso só com ficha completa

**Files:**
- Modify: `packages/core/src/pessoas.ts` (+ teste), `apps/web/src/app/(app)/usuarios/acoes.ts` (convite), `apps/web/src/app/(app)/pessoas/[id]/page.tsx`

**Interfaces:**
- Produces: `darAcesso(db, a, pessoaId, perfilId): Promise<{ usuarioId: string; email: string }>`.
  - Exige administrador e `camposFaltando(p).length === 0`. Se faltar algo, dá o erro "Complete a ficha antes: CPF, endereço".
  - Cria o `usuario` com nome e e-mail da pessoa, liga `pessoa.usuarioId` e aplica o perfil.
- O botão "Dar acesso" chama `darAcesso` e o convite do Supabase que já existe (o mesmo do fluxo atual de Usuários).
- O "Novo usuário" atual some: novas pessoas entram só por Pessoas.

- [ ] Testes: ficha incompleta → erro listando os campos; ficha completa → usuário criado com o perfil; segunda chamada → erro "Essa pessoa já tem acesso".
- [ ] Implementar e commitar.

### Task 7: Atividade e aparelhos (administrador)

**Files:**
- Create: `packages/core/src/atividade.ts` (+ teste), `apps/web/src/app/(app)/usuarios/atividade/page.tsx`
- Modify: schema/migração 0027 (`dispositivo.revogadoEm` timestamp null), `packages/core/src/sessao.ts`, o carregamento de sessão em `apps/web/src/lib/sessao.ts`

**Interfaces:**
- Produces:
  - `listarAtividade(db, a, f: { usuarioId?; area?: Modulo|'acessos'; de: string; ate: string; pagina: number }): Promise<{ itens: ItemAtividade[]; temMais: boolean }>`.
    - `ItemAtividade` = { quando, quem, acao: 'entrou'|'criou'|'editou'|'apagou'|'restaurou'|'exportou', oQue: string }.
    - A tradução tabela → área fica num mapa fixo.
  - `listarAparelhos(db, a, usuarioId)`.
  - `desconectarAparelho(db, a, dispositivoId)`: grava `revogadoEm`.
  - `aparelhoRevogado(db, usuarioId, identificador): Promise<boolean>`: a sessão encerra e manda para `/entrar` quando for true.

- [ ] Testes:
  - ação de usuário comum → `AcessoNegado`;
  - filtro por pessoa;
  - aparelho revogado → `aparelhoRevogado` true, e `registrarAparelho` do mesmo identificador não "desrevoga".
- [ ] Implementar e commitar.

### Task 8: Minhas configurações

**Files:**
- Create: `apps/web/src/app/(app)/conta/page.tsx`, `conta/acoes.ts`, `packages/core/src/minhas-configuracoes.ts` (+ teste)
- Modify:
  - `apps/web/src/components/inatividade.tsx`: o tempo vem por prop do layout, não do env;
  - `apps/web/src/app/(app)/layout.tsx`;
  - `apps/web/src/lib/env.ts`: o env vira só o padrão;
  - `apps/web/src/app/api/avisos/enviar/route.ts`: horário de silêncio e canais.

**Interfaces:**
- Produces:
  - `OPCOES_INATIVIDADE = [15, 30, 60, 120, 480]` (minutos).
  - `limiteDeInatividade(a: Acesso, cfg: { maxOutros: number; maxAdmin: number }): number`, com padrão 120 / 480.
  - `opcoesDeInatividade(a, cfg): number[]`.
  - `PREFERENCIAS` (chaves em `preferencia`):
    - `minutos_inatividade`;
    - `tela_inicial` ('painel'|'eventos'|'financeiro');
    - `escopo_inicial` ('pj'|'pf');
    - `ocultar_saldos` bool;
    - `agenda_vista` ('calendario'|'cascata');
    - `tamanho_texto` ('normal'|'grande');
    - `densidade` ('confortavel'|'compacta');
    - `avisos` { tipos: string[]; canais: ('push'|'email')[]; silencioDe: 'HH:MM'; silencioAte: 'HH:MM' }.
  - `lerMinhasPreferencias(db, a)` / `salvarMinhaPreferencia(db, a, chave, valor)`: valida cada chave com zod e recusa minutos acima do limite.
  - `emSilencio(agoraHHMM: string, de: string, ate: string): boolean`: atravessa a meia-noite (22:00 a 07:00).
- Segurança na tela:
  - trocar senha: `supabase.auth.updateUser` depois de reautenticar;
  - trocar o app de 2FA: unenroll mais enroll, no fluxo existente de `configurar-2fa`;
  - "Sair dos outros aparelhos": `signOut({ scope: 'others' })` mais `revogadoEm` nos outros `dispositivo`.
- O nome no menu e no Painel usa `nomesDoUsuario` (Task 2).

- [ ] Testes:
  - outro usuário salvando 480 → erro; administrador salvando 480 → ok;
  - `emSilencio('23:30','22:00','07:00')` true; `('12:00','22:00','07:00')` false.
- [ ] Implementar, verificar no navegador e commitar.

## Parte A2. Configurações e dados limpos

### Task 9: Configurações por seção e itens novos

**Files:**
- Modify: `packages/financeiro/src/configuracao.ts` (+ teste), `apps/web/src/app/(app)/configuracao/**`
- Create: `packages/db/migrations/0028_configuracao_secoes.sql` (migração de dados)

**Interfaces:**
- Produces:
  - `DefinicaoItem` ganha `secao: SecaoConfiguracao`.
  - `SECOES_CONFIGURACAO`: empresa, pessoal, financeiro, documentos, producao, crm, acessos, notificacoes, assistente, lixeira. Títulos conforme o spec 2.
  - Itens novos:
    - `cnpj`, `endereco_empresa`, `contador_nome`, `contador_contato`;
    - `comissao_padrao_bp` (2000);
    - `sessao_max_outros_min` (120), `sessao_max_admin_min` (480);
    - `lixeira_dias` (30);
    - `data_inicio_pj`, `data_inicio_pf` (vazio = desde sempre).
  - Saem de `ITENS_CONFIGURACAO`: `contador` (valor), `internet`, `starlink`, `operadora`, `ajuda_aluguel`. A migração cria um `despesa_modelo` mensal para cada valor preenchido, na categoria equivalente que já existe, e mantém a linha antiga em `configuracao`.
- Tela: navegação lateral por seção no desktop e seletor no celular. A página continua `/configuracao`, com `?secao=`.

- [ ] Testes:
  - `itensDeConfiguracao` agrupa por seção;
  - a migração com `internet` preenchido gera um modelo mensal com o valor, e não duplica ao rodar de novo.
- [ ] Implementar e commitar.

### Task 10: Vários modelos por tipo

**Files:**
- Create: migração `0029_modelo_documento.sql`, `packages/producao/src/modelos.ts` (+ teste)
- Modify: `packages/producao/src/ficha.ts` (`padraoDe` lê o modelo padrão), tela de configuração, seção documentos

**Interfaces:**
- Produces:
  - Tabela `modelo_documento`:
    - id;
    - `tipo` text, com check em ('rider_camarim','rider_tecnico','rider_efeitos','room_list','flight_list','checklist');
    - nome;
    - `conteudo` jsonb;
    - `padrao` bool, com unique parcial (tipo) where padrao and not arquivado;
    - arquivado;
    - criadoEm.
  - Migração: o valor atual de cada chave de configuração desses tipos vira um modelo "Padrão".
  - `listarModelos(db, a, tipo)`, `criarModelo`, `editarModelo`, `marcarPadrao`, `arquivarModelo`.
  - `modeloPadrao(db, tipo): Promise<unknown | null>`.
- Na ficha, um seletor "Usar modelo:" ao lado dos campos de rider, room list e flight list.

- [ ] Testes: marcar outro como padrão desmarca o anterior; a ficha nova usa o padrão; arquivar o padrão deixa sem padrão.
- [ ] Implementar e commitar.

### Task 11: Caixinha com "+" (componente)

**Files:**
- Create: `apps/web/src/components/lista-com-criacao.tsx`
- Modify: os campos de categoria (lançamento), função (pessoa e equipe), grupo e centro de custo (Task 17)

**Interfaces:**
- Produces: `<ListaComCriacao itens={{id,nome}[]} valor nome rotulo criar={(nome)=>Promise<{id}>} gerenciarHref? />`.
  - É um combobox acessível: digitar filtra; se não houver resultado, aparece `+ Criar "texto"`; o item gerenciar abre o diálogo (renomear, reordenar, arquivar) pelas ações já existentes.
  - Teclado: setas, Enter, Esc.
  - Usa `role="combobox"` e `aria-activedescendant`.

- [ ] Verificar no navegador: criar categoria "Pedágio" no campo, só pelo teclado.
- [ ] Commit.

### Task 12: Sem exemplos e data de início

**Files:**
- Modify:
  - `packages/financeiro/src/configuracao.ts`: tira os "(exemplo)"; `nome_documentos` sem padrão fixo;
  - `packages/financeiro/src/preparar.ts`: `nome_documentos` = nome do dono;
  - `packages/financeiro/src/visoes.ts`: `saldosPorCaixa` e `fluxoDeCaixa` somam o saldo de abertura e ignoram `antesDoControle`;
  - `packages/eventos/src/eventos.ts`: a geração de lançamentos respeita parcelas recebidas.
- Create:
  - migração `0030_inicio_controle.sql`;
  - `packages/financeiro/src/inicio.ts` (+ teste);
  - `apps/web/src/app/(app)/configuracao/inicio/page.tsx`: assistente em 4 passos (data, saldos, parcelas, fatura anterior).

**Interfaces:**
- Produces:
  - Tabela `saldo_abertura`: contaId (unique), data, valorCentavos (pode ser negativo), criadoPor, criadoEm.
  - `evento_parcela.recebidaAntesDoControle` bool default false.
  - `lancamento.antesDoControle` bool default false.
  - `definirInicio(db, a, escopo, data|null)`.
  - `definirSaldoAbertura(db, a, contaId, valorCentavos)`.
  - `marcarParcelaRecebida(db, a, parcelaId, recebida: boolean)`:
    - marcada: o cachê e a comissão da parcela ficam `pago` com `antesDoControle = true`, e a data de pagamento é o vencimento;
    - desmarcada: voltam para `previsto` e `antesDoControle = false`, no mesmo lançamento.
  - `parcelasParaMarcar(db, a): Promise<{ eventoId; rotulo; parcelas: {id, numero, total, vencimento, valorCentavos, recebida}[] }[]>`: shows com parcela vencendo antes da data de início.
  - `registrarFaturaAnterior(db, a, cartaoId, valorCentavos, vencimento)`: lançamento único "Fatura anterior ao controle".
  - Shows inteiros antes da data, sem parcela depois dela, recebem `semFinanceiro = true` pelo assistente, com confirmação.
- Importação do System One: o sinal pago vira parcela 1 marcada.

- [ ] Testes:
  - o saldo com abertura de 1.000,00 e um pago de 200,00 dá 1.200,00;
  - **parcela marcada não altera o saldo nem o fluxo, mas entra no faturamento do show**;
  - **marcar, desmarcar e marcar de novo mantém um lançamento só**;
  - **mudar a data de início depois de marcar não muda o saldo**;
  - o seed de produção não contém "(exemplo)": grep em `ITENS_CONFIGURACAO`.
- [ ] Implementar e commitar.

## Parte A3. Lixeira

### Task 13: Apagar, restaurar e expurgar (regras)

**Files:**
- Create: migração `0031_lixeira.sql`, `packages/core/src/lixeira.ts` (+ teste)
- Modify: as consultas de `lancamento`, `evento`, `cliente`, `negociacao`, `pessoa` e `despesa_modelo` em todos os pacotes. Fazer grep por `.from(<tabela>)` e incluir `isNull(<tabela>.apagadoEm)`.

**Interfaces:**
- Produces:
  - Colunas `apagadoEm`, `apagadoPor` e `loteLixeira` (uuid) nessas seis tabelas.
  - `bloquear_exclusao()` passa a aceitar a exclusão quando `current_setting('app.expurgo', true) = 'on'`. O caminho existe só para o expurgo.
  - `TipoLixeira = 'lancamento'|'evento'|'cliente'|'negociacao'|'pessoa'|'despesa_modelo'`.
  - `apagar(db, a, tipo, id): Promise<{ lote: string }>`: exige "editar" no módulo do tipo. Leva os ligados no mesmo lote:
    - evento → lançamentos com `eventoId` e origem, parcelas, equipe;
    - cliente → negociações;
    - despesa_modelo → lançamentos previstos.
  - `restaurar(db, a, lote)`: devolve o lote inteiro.
  - `listarLixeira(db, a)`: { lote, tipo, rotulo, apagadoEm, apagadoPor, itensLigados }[], só dos módulos que a pessoa edita.
  - `expurgar(db, a, lote)`: só administrador. Faz a exclusão física em ordem de dependência, dentro da transação, com `set local app.expurgo = 'on'`. Na pessoa, os dados pessoais saem de verdade (LGPD).
  - `expurgarVencidos(db, hoje, dias)`: chamado pela rotina.
  - Helper `vivo(t)` em `@djboss/db` = `isNull(t.apagadoEm)`.

- [ ] Testes:
  - apagar um show tira ele de `listarEventos`, `margemDoEvento`, `saldosPorCaixa`, `fluxoDeCaixa`, DRE e `quartasDeRepasse`;
  - **cada função de soma tem um teste de "apagado não soma"**;
  - restaurar o lote devolve tudo;
  - expurgo de lote vencido some do banco, e a auditoria registra;
  - usuário sem edição → `AcessoNegado`.
- [ ] Implementar e commitar.

### Task 14: Lixeira na tela

**Files:**
- Create:
  - `apps/web/src/app/(app)/lixeira/page.tsx` e `acoes.ts`;
  - `apps/web/src/components/aviso-desfazer.tsx`: toast "Apagado. Desfazer", 8 s, com `aria-live`;
  - `apps/web/src/app/api/lixeira/limpar/route.ts`: Bearer `CRON_SECRET`, 1/min, mesmo padrão de `api/avisos/enviar`.
- Modify: botões de apagar em lançamento, show, cliente, negociação, pessoa e despesa fixa. O menu ganha "Lixeira" em Configurações.

- [ ] **Editar datas** (spec 3.3), confirmado no código antes de mexer:
  - a data do show muda em "Corrigir dados" (`editarEvento`). Mudar a data move os vencimentos sem parcela e a quarta do repasse; teste em `eventos.test.ts`;
  - o lançamento previsto aceita mudar competência e vencimento; o pago aceita mudar a data de pagamento. Se a edição não existir em `lancamentos.ts`, criar `editarDatas(db, a, id, { competencia?, vencimento?, dataPagamento? })`, com teste.
- [ ] Verificar no navegador: apagar, desfazer, apagar, restaurar pela Lixeira, expurgar com confirmação.
- [ ] Commit.

## Parte A4. Financeiro base

### Task 15: Categorias novas e juntar categorias

**Files:**
- Modify: `packages/financeiro/src/categorias.ts` (+ teste)

**Interfaces:**
- Produces:
  - `CATEGORIAS_PADRAO` ganha:
    - receitas: Distribuição musical, Venda de equipamento, Publicidade e parcerias, Licenciamento, Ajuda de custo;
    - despesas: Combustível, Pedágio, Alimentação, Hospedagem, Manutenção do veículo, Estacionamento, Equipamento, Transporte por aplicativo, Equipe do show.
    - Quando já existe categoria com nome parecido, vira subcategoria da existente; conferir a lista atual antes.
  - `juntarCategorias(db, a, origemId, destinoId)`: move lançamentos, orçamentos e subcategorias (unindo as de mesmo nome) e arquiva a origem.

- [ ] Testes: `garantirCategoriasPadrao` 2× não duplica; juntar move os lançamentos e arquiva a origem; juntar receita com despesa → erro.
- [ ] Implementar e commitar.

### Task 16: Lançar rápido e categoria sugerida

**Files:**
- Create: `packages/financeiro/src/sugestao.ts` (+ teste)
- Modify: formulário de novo lançamento em `apps/web/src/app/(app)/financeiro/**` (atalhos e `ListaComCriacao`)

**Interfaces:**
- Produces:
  - `normalizarDescricao(s): string[]`: minúsculas, sem acento, sem números, palavras com 3 letras ou mais.
  - `PALAVRAS_CATEGORIA: Record<string, string>`: gasolina|etanol|diesel|posto|ipiranga|shell → Combustível; pedagio|sem parar → Pedágio; ...
  - `sugerirCategoria(db, a, descricao, tipo): Promise<{ categoriaId; subcategoriaId: string|null; motivo: 'historico'|'palavra' } | null>`. O histórico (categoria mais usada com a mesma primeira palavra relevante, últimos 12 meses) vence o dicionário.
- A tela tem os atalhos Receita, Despesa, Compra no cartão, Transferência e Foto do comprovante. A Foto aparece desabilitada, com "chega no próximo bloco".

- [ ] Testes: "Gasolina Ipiranga Km 32" → Combustível por palavra; com 3 lançamentos "Posto X" em Viagem, a sugestão é Viagem por histórico; descrição vazia → null.
- [ ] Implementar e commitar.

### Task 17: Centros de custo e rateio

**Files:**
- Create: migração `0032_centro_custo_rateio.sql`, `packages/financeiro/src/rateio.ts` (+ teste)
- Modify:
  - `packages/eventos/src/margem.ts`: a margem usa a parte do rateio;
  - a tela do show ganha o bloco "Gastos do show";
  - o formulário de despesa ganha "Dividir entre shows".

**Interfaces:**
- Produces:
  - Tabela `centro_custo`: id, nome unique, arquivado, criadoEm.
  - Coluna `lancamento.centroCustoId`.
  - Tabela `lancamento_rateio`: lancamentoId, eventoId|centroCustoId (exatamente um), valorCentavos > 0.
  - `dividirValor(totalCentavos: number, partes: number, pesos?: number[]): number[]`: a sobra dos centavos vai para o primeiro.
  - `ModoRateio = 'igual'|'cache'|'manual'`.
  - `definirRateio(db, a, lancamentoId, destinos: {eventoId?|centroCustoId?; valorCentavos?; percentualBp?}[], modo)`: a soma tem que bater com o lançamento.
  - `sugerirRateio(db, a, data): Promise<{ eventoId; rotulo }[]>`: shows verdes ou amarelos de sexta a domingo da mesma semana, mais os da mesma dobra (`crm/dobras.ts`).
  - `gastosDoShow(db, a, eventoId): Promise<{ lancamentoId; descricao; categoria; origem: 'direto'|'rateio'; valorCentavos }[]>`.
  - `sugerirCentroCusto(db, a, data): Promise<{ eventoId?; centroCustoId? } | null>`: show do dia ou da véspera.

- [ ] Testes:
  - `dividirValor(10000, 3)` → `[3334, 3333, 3333]`;
  - pesos 9.000/6.000 dividindo 1.000,00 → 600,00 e 400,00;
  - a margem do show com rateio de 1/3 de um hotel de 900 usa 300;
  - soma divergente → erro;
  - sexta, sábado e domingo da mesma semana sugeridos juntos.
- [ ] Implementar e commitar.

### Task 18: Cartões: fatura ao vivo, limite, parcelado e débito

**Files:**
- Modify: schema/migração `0033_cartao_limite_debito.sql`, `packages/financeiro/src/lancamentos.ts` (+ teste), `packages/financeiro/src/cadastros.ts` (cartão), telas de cartão e fatura

**Interfaces:**
- Produces:
  - `cartao` ganha `limiteCentavos` null, `alertaLimitePct` int default 80 e `contaDebitoId` → conta null.
  - `resumoFaturaAberta(db, a, cartaoId, hoje): Promise<{ faturaId; totalCentavos; deShowsCentavos; geralCentavos; usadoPct: number|null; alerta: boolean }>`.
  - `lancarCompraParcelada(db, a, dados & { parcelas: number })`: N lançamentos, um por fatura seguinte (`parcelaNumero`/`parcelaTotal`). A margem do show usa a soma. Antes de criar, conferir se `lancamentos.ts` já faz isso e reaproveitar.
  - `lancarDebito(db, a, dados & { cartaoId })`: lançamento `cartao_debito`, `pago` na data, na conta `contaDebitoId`. Cartão sem débito → erro "Esse cartão não tem débito cadastrado".
- O aviso de limite usa o push existente (`avisos.ts`), tipo novo `limite_cartao`.

- [ ] Testes:
  - compra de 300,00 em 3× com fechamento dia 10, feita em 15/01 → faturas de fev, mar e abr com 100,00 cada;
  - `usadoPct` com limite de 1.000,00 e 850,00 usados → 85 e alerta;
  - débito sai do saldo no dia.
- [ ] Implementar e commitar.

### Task 19: Explorar gastos

**Files:**
- Create: `packages/financeiro/src/explorar.ts` (+ teste), `apps/web/src/app/(app)/financeiro/explorar/page.tsx`

**Interfaces:**
- Produces:
  - `FiltrosGastos` = { de; ate; categoriaIds?; centroCustoId?; eventoId?; cartaoId?; contaId?; formaPagamento?; pessoaId?; etiquetaIds?; escopo }.
  - `explorarGastos(db, a, f): Promise<{ totalCentavos; porCategoria: {categoria; valorCentavos}[]; itens: LinhaGasto[] }>`: conta o rateio pela parte e ignora a lixeira.
  - O filtro salvo usa a tabela `filtroSalvo` que já existe, com `tela = 'explorar'`.
  - A exportação usa os geradores de PDF e XLSX de `@djboss/relatorios`.
- O gráfico por categoria segue a skill dataviz, com a paleta validada pelo script.

- [ ] Testes: filtro por categoria e período soma certo; lançamento rateado entra pela parte; filtro salvo volta igual.
- [ ] Implementar e commitar.

## Parte A5. Agenda e shows

### Task 20: Cachê × ajuda de custo e comissão editável

**Files:**
- Modify:
  - `packages/eventos/src/regras.ts` (+ teste);
  - `packages/eventos/src/eventos.ts` (+ teste);
  - `packages/eventos/src/repasses.ts`;
  - `packages/eventos/src/system-one.ts` (+ teste);
  - o simulador em `packages/crm` e `packages/simulador`;
  - os formulários `eventos/novo`, `eventos/[id]` e `campos-evento.tsx`.
- Create: migração `0034_ajuda_custo.sql`

**Interfaces:**
- Produces:
  - `evento.ajudaCustoCentavos` int not null default 0, com check `>= 0 and (cache is null or ajuda < cache)`.
  - `origem_evento` ganha `'ajuda'`.
  - `cacheCentavos` continua sendo o **valor total da data** (os dados antigos seguem válidos).
  - `cacheArtistico(totalCentavos, ajudaCentavos): number` = total − ajuda.
  - `comissaoDoShow(total, ajuda, bp)` = `comissaoCentavos(cacheArtistico(total, ajuda), bp)`.
  - `esperadoDoRepasse(total, ajuda, bp)` = total − comissão. **A assinatura muda; atualizar todas as chamadas.**
  - `fatiasDoShow(parcelas: number[], ajuda: number): { artistico: number; ajuda: number }[]`: a ajuda vai inteira na última parcela. Se a última for menor ou igual à ajuda, dá o erro "A última parcela precisa ser maior que a ajuda de custo".
  - A comissão por parcela usa `comissaoPorParcela(artisticoTotal, bp, artisticos)`.
  - Geração de lançamentos: por parcela, cachê (artístico) na categoria do cachê, ajuda (origem `'ajuda'`, categoria "Ajuda de custo") na última, e a comissão.
  - O padrão da comissão vem de `comissao_padrao_bp`. O formulário ganha "Comissão da agência (%)", editável por show, para quem `veFinanceiroDoShow`.
  - Tela do show: "Valor total · Ajuda de custo · Cachê artístico · Comissão · Repasse esperado" e "Ajuda recebida × gasto de viagem" (categorias Combustível, Alimentação, Hospedagem, Pedágio, Estacionamento, via `gastosDoShow`).
  - System One: o cabeçalho "Ajuda de custo" (ou variações sem acento) é reconhecido. Se vierem "total" e "cachê", ajuda = total − cachê.

- [ ] Testes:
  - 900000 total, 180000 ajuda, 2000 bp → comissão 144000, repasse 756000;
  - bp 1000 → comissão 72000;
  - parcelas [300000, 300000, 300000] com ajuda 180000 → artísticos [300000, 300000, 120000], com a ajuda na 3ª;
  - **ajuda de 350000 nas mesmas parcelas → erro**;
  - show antigo (ajuda 0) dá os mesmos valores de antes;
  - importação com a coluna de ajuda.
- [ ] Implementar e commitar.

### Task 21: Agenda em cascata e mini legenda

**Files:**
- Modify: `apps/web/src/app/(app)/eventos/page.tsx`, `eventos/componentes.tsx`, `eventos/calendario.ts` (+ teste, se houver regra pura)

**Interfaces:**
- Produces:
  - `Vista` ganha `'cascata'`. Sem `?vista`, vale a preferência `agenda_vista` (Task 8), senão o calendário do mês.
  - Na cascata:
    - lista contínua de hoje em diante, agrupada por mês com títulos;
    - **por padrão `status = verde`**, com os chips "Só confirmados · Todos";
    - cada linha mostra "DD/MM · dia da semana · nome · cidade" e o selo de status.
  - `agruparPorMes<T extends { data: string }>(itens: T[]): { mes: string; titulo: string; itens: T[] }[]`, em `calendario.ts`. É reutilizado na Task 25.
  - `<LegendaStatus />`: bolinha mais nome (Confirmado, Reserva com prazo, Cancelado), na barra de ferramentas da agenda. A prop `ajuda` do cabeçalho sai.
  - O controle de vista é segmentado: Mês · Semana · Dia · Cascata. Mudar a vista grava a preferência.

- [ ] Teste de `agruparPorMes`: ordem, títulos "Dezembro de 2026", e lista vazia → [].
- [ ] Verificar no navegador, em 375 px e no desktop.
- [ ] Commit.

### Task 22: Equipe adicional com valor

**Files:**
- Modify: migração `0035_equipe_valor.sql`, `packages/eventos/src/eventos.ts` (+ teste), tela do show (equipe), `packages/core/src/grupos.ts` (função ↔ subcategoria)

**Interfaces:**
- Produces:
  - `evento_equipe` ganha `pessoaId` → pessoa, `valorCentavos` null e `lancamentoId` → lancamento null. O check de pessoa passa a ser "exatamente um entre usuarioId, pessoaId, nome".
  - `adicionarEquipe(db, a, eventoId, { pessoaId?; nome?; funcao; valorCentavos? })`: com valor e acesso ao Financeiro (editar), cria a despesa prevista com:
    - categoria "Equipe do show", subcategoria = função;
    - `eventoId`;
    - forma `pix`;
    - observação "Pix: <chave da pessoa>";
    - vencimento na data do show.

    Sem acesso ao Financeiro, grava só a equipe, e o valor fica pendente para o administrador.
  - `removerEquipe` cancela a despesa ainda prevista.
  - `equipeDoShow(db, a, eventoId)`: junta `evento_equipe` com as despesas da categoria "Equipe do show" desse show que não têm equipe ligada (origem `'financeiro'`).
  - `criarFuncao` e `editarFuncao` garantem a subcategoria com o mesmo nome em "Equipe do show".
  - O valor padrão da função é sugerido no formulário.

- [ ] Testes:
  - adicionar um iluminador com 40000 cria a despesa prevista ligada;
  - uma despesa "Equipe do show" lançada no financeiro aparece em `equipeDoShow`;
  - remover cancela a despesa;
  - uma pessoa de Produção sem Financeiro adiciona sem valor.
- [ ] Implementar e commitar.

### Task 23: Duplicar show

**Files:**
- Modify: `packages/eventos/src/eventos.ts` (+ teste), tela do show

**Interfaces:**
- Produces: `duplicarEvento(db, a, id, novaData): Promise<string>`.
  - Copia nome, local, cidade, contratante, cachê, ajuda, comissão e equipe (sem valores já pagos).
  - O status vira amarelo, com prazo de reserva em 7 dias.
  - Parcelas, ficha e lançamentos não são copiados.

- [ ] Teste: a cópia mantém os dados e não traz lançamentos.
- [ ] Implementar e commitar.

## Parte A6. Produção

### Task 24: Room list e flight list com pessoas cadastradas

**Files:**
- Modify: `packages/producao/src/regras.ts` (+ teste), `packages/financeiro/src/configuracao.ts` (`TIPOS_DE_QUARTO` + "outro"), `packages/producao/src/documentos.ts`, `apps/web/src/app/(app)/producao/[eventoId]/**`

**Interfaces:**
- Produces:
  - `Quarto` = { tipo: string; nomeOutro?: string; vagas: number; hospedes: { pessoaId?: string; nome: string }[] }.
  - `lerQuartos(bruto)` aceita o formato antigo `{tipo, hospedes: string}` e o converte (vagas pelo tipo; texto vira um hóspede).
  - Quartos sem limite de quantidade. Hóspedes ≤ vagas, senão dá o erro "Esse quarto tem N vagas".
  - `Voo` ganha `pessoaId?`.
  - Na geração do PDF e do .docx, nome, CPF e nascimento vêm de `pessoa` quando houver `pessoaId`. O CPF sai formatado no documento interno da produção, como hoje.

- [ ] Testes: o formato antigo continua lendo; quarto "outro" com 5 vagas e 5 pessoas está ok, com 6 dá erro; o voo com pessoa preenche CPF no documento.
- [ ] Implementar e commitar.

### Task 25: Produção por mês e barra "pronto para o show"

**Files:**
- Modify: `packages/producao/src/ficha.ts`, `packages/producao/src/regras.ts` (+ testes), `apps/web/src/app/(app)/producao/page.tsx`, `producao/[eventoId]/page.tsx`

**Interfaces:**
- Consumes: `agruparPorMes` (Task 21).
- Produces:
  - `progressoDaFicha(p: { obrigatoriosTotal; obrigatoriosFeitos; checklistTotal; checklistFeitos }): { pct: number; faltam: number }`. Usa `Math.floor`, para 100% só aparecer quando estiver tudo feito; total 0 → pct 0.
  - `CartaoDoQuadro` ganha `obrigatoriosTotal`, `obrigatoriosFeitos` e `progresso`.
    - Obrigatório feito = status `confirmado` ou `nao_se_aplica`.
    - Sem ficha → `obrigatoriosTotal = OBRIGATORIOS.length` e feitos 0.
  - Página:
    - `?mes=AAAA-MM` filtra;
    - os chips "Todos · <meses com show>" aparecem acima das colunas;
    - em Todos, cada coluna tem um título por mês.
  - Cartão: barra com `role="progressbar"`, de 0 a 100, com o texto "80% · faltam 2" ou "100% · Pronto". Amarela abaixo de 100 e verde em 100. A barra só de checklist sai.
  - Ficha: a mesma barra no topo, atualizada a cada gravação.

- [ ] Testes: 3 obrigatórios mais 7 itens com 8 feitos → `{pct: 80, faltam: 2}`; 9 de 10 → 90 (nunca arredonda para 100); tudo feito → 100.
- [ ] Implementar, verificar no navegador e commitar.

## Task 26: Fechamento do Bloco A
- [ ] `npm test`: todos verdes. Anotar a contagem; eram 538 antes do bloco.
- [ ] `npm run typecheck` e `npm run build` com saída limpa.
- [ ] Rodar as migrações 0025 a 0035 num banco de teste limpo e de novo sobre ele (idempotência dos dados), com `npm run db:migrate` só no ambiente de desenvolvimento.
- [ ] Passar no navegador interno, com dados fictícios, por:
  - Pessoas;
  - Usuários/perfis;
  - Minhas configurações;
  - Configurações por seção;
  - assistente de início;
  - Lixeira;
  - novo lançamento;
  - Explorar;
  - show (valores, equipe, gastos);
  - agenda em cascata;
  - Produção por mês.
- [ ] Atualizar `pendencias.md` com o que depende do dono:
  - perfis reais;
  - dados das pessoas;
  - data de início;
  - saldos de abertura;
  - agendamento de `/api/lixeira/limpar` na Vercel.
- [ ] Resumo ao dono e parada para aprovação antes do Bloco B.
