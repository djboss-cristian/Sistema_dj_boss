# Fase 1: Base e acesso (resumo)

Status: **concluída e validada no Supabase de desenvolvimento (São Paulo), aguardando aprovação do dono para a Fase 2**.
Data: 02/12/2026.

## Validação de ponta a ponta (02/12/2026)
- Banco no Supabase: 11 tabelas, todas com RLS, 9 gatilhos de auditoria, auditoria imutável (`npm run verificar -w @djboss/db`).
- Login do dono com senha e app autenticador (cadastro do QR no primeiro acesso): funcionando.
- Menu do dono com os 8 itens; Painel do dia; Financeiro com os 3 caixas, contas e cartões do seed.
- Conta de teste adicionada e desativada pela tela (fica guardada, desativada, como manda a regra).
- Número completo recusado pelo navegador e pelo servidor, mesmo quando a checagem do navegador é burlada.
- Usuários: permissões padrão corretas nos 4 papéis; mudança com código errado é recusada e nada muda.
- Celular e tema escuro na área logada.

## Correções feitas na validação
1. Endereço do projeto no `.env.local` com uma letra trocada: o app não chegava ao Supabase. Corrigido.
2. Primeiro acesso caía na tela de código antes do QR. Agora vai direto ao QR quando o app autenticador ainda não foi cadastrado.
3. Colar o número completo no campo de 4 dígitos guardava os 4 **primeiros** dígitos sem aviso. Agora o número completo é recusado com mensagem.
4. Quando o servidor recusava um formulário, todos os campos eram apagados. Agora só limpam depois de salvar.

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
1. **404 para quem não tem permissão, testado com login real**: coberto pelos testes automáticos; com login real exige uma segunda conta (ex.: convidar a Fernanda fictícia com um e-mail seu de teste).
2. **Cadastro aberto no Supabase**: "Allow new users to sign up" ainda está ligado. Desligar em Authentication > Sign In / Providers.
3. Menu no celular: os itens rolam para o lado; funciona, mas os últimos não aparecem sem rolar.
4. **Chave de acesso (passkey)** como alternativa ao app autenticador: não feita. Hoje só TOTP.
5. **Alerta de aparelho novo por e-mail**: hoje o aviso aparece só no painel. Por e-mail, depende de um serviço de envio (decisão do dono).
6. Validade da sessão: configurar no painel do Supabase (Authentication > Sessions).
7. Revisão mensal de permissões: a tela existe, mas o lembrete automático fica para a Fase 7 (relatórios).
8. Mudanças em relação ao plano: npm workspaces em vez de pnpm (o Node 26 não traz o corepack); service worker escrito à mão em vez do Serwist (menos dependências, mesmo resultado nesta fase).
