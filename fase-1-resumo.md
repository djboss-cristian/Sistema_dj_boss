# Fase 1: Base e acesso (resumo)

Status: **código pronto, aguardando validação do dono**. O login com dois fatores só pode ser testado de ponta a ponta depois que o projeto Supabase de desenvolvimento existir.
Data: 02/12/2026.

## O que foi feito
- Repositório Git e monorepo (npm workspaces): `apps/web`, `packages/db`, `packages/core`, `packages/financeiro`.
- Banco: esquema Drizzle e 3 migrações versionadas (`0000_base`, `0001_auditoria`, `0002_rls`).
- Auditoria imutável: gatilhos registram quem, quando e o quê (antes e depois) em todas as tabelas. Alterar, apagar ou esvaziar a auditoria é bloqueado pelo banco.
- Financeiro sem exclusão física: caixa, conta e cartão só podem ser desativados.
- RLS ligado em todas as tabelas, sem nenhuma política: a API pública do Supabase não lê nem grava nada. Todo acesso passa pelo servidor.
- Permissões por módulo (nenhum, ver, editar), papéis padrão, delegação registrada e desligamento imediato.
- Menu montado no servidor: o Financeiro não existe para quem não tem permissão (nem no menu, nem na URL, que dá 404).
- Carteiras: vendedor só vê a própria carteira, inclusive na busca e na abertura por id. O administrador vê tudo e transfere com motivo registrado.
- Caixas (os três padrão), contas e cartões. Só os 4 últimos dígitos são aceitos; o número completo é recusado.
- Login: e-mail e senha, depois o código do app autenticador (TOTP). O cadastro do app é obrigatório no primeiro acesso.
- Confirmação extra com o código do app para alterar permissões e encerrar acesso.
- Bloqueio por inatividade (30 min, configurável) e aviso no painel quando há login em aparelho novo.
- Tema claro (padrão) e escuro em um toque. Paleta couro, pasto e dourado, títulos em Zilla Slab e texto em Figtree.
- PWA instalável: manifesto, ícones, service worker e tela "Sem conexão".
- Cabeçalhos de segurança HTTP e seed com dados fictícios.

## Testes (52, todos passando)
- Auditoria registra autor e conteúdo; é imutável; caixa não pode ser excluído.
- **Financeiro invisível sem permissão** (menu e servidor).
- **Carteira isolada entre vendedores** (lista, busca, abertura por id, transferência).
- Permissões padrão por papel, delegação registrada, só o dono altera.
- Cartão e conta recusam número completo.
- Vínculo do login com o cadastro, aparelho novo, RLS em todas as tabelas.
- Data `DD/MM - Nome do show` no fuso de São Paulo.

Comandos: `npm test`, `npm run typecheck`, `npm run build`.

## Como rodar com o Supabase (passos do dono)
1. Criar o projeto Supabase na região **South America (São Paulo)**.
2. Preencher `apps/web/.env.local` (já criado vazio, a partir do `.env.example`). É o único arquivo de segredos.
3. `npm run db:migrate` e depois `npm run db:seed`.
4. No Supabase, em Authentication, criar o login com o mesmo e-mail de `SEED_DONO_EMAIL`.
5. `npm run dev` e entrar. No primeiro acesso, o sistema pede para cadastrar o app autenticador.

## Pendências da Fase 1
1. **Teste de ponta a ponta do login com dois fatores**: depende do projeto Supabase.
2. **Chave de acesso (passkey)** como alternativa ao app autenticador: não feita. Hoje só TOTP.
3. **Alerta de aparelho novo por e-mail**: hoje o aviso aparece só no painel. Por e-mail, depende de um serviço de envio (decisão do dono).
4. Validade da sessão: configurar no painel do Supabase (Authentication > Sessions).
5. Revisão mensal de permissões: a tela existe, mas o lembrete automático fica para a Fase 7 (relatórios).
6. Mudanças em relação ao plano: npm workspaces em vez de pnpm (o Node 26 não traz o corepack); service worker escrito à mão em vez do Serwist (menos dependências, mesmo resultado nesta fase).
