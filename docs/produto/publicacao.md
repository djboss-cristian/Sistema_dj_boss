# Publicação: passo a passo

Ordem: 1) Supabase de produção → 2) Vercel e domínio → 3) avisos agendados.
Regra de ouro: **senhas e chaves só nos painéis e no arquivo `.env.producao.local`**. Nunca em chat, e-mail ou código.

## 1. Supabase de produção

O projeto atual continua sendo o de desenvolvimento (com dados de exemplo). Produção é um projeto novo e vazio.

### 1.1 Criar o projeto
1. Em supabase.com/dashboard, clique em **New project**.
2. Preencha:
   - **Name:** `djboss-producao`
   - **Database Password:** clique em *Generate a password* e guarde no seu gerenciador de senhas
   - **Region:** *South America (São Paulo)*
3. Plano **Pro**, decisão já aprovada na Fase 0. É ele que dá o backup diário e não pausa o projeto por falta de uso.

### 1.2 Arquivo de segredos de produção (você preenche)
1. Na pasta `apps/web`, crie o arquivo `.env.producao.local`. O git já ignora esse arquivo.
2. Copie para ele, do `.env.example`, só estas três linhas:
   ```
   DATABASE_URL=
   DONO_NOME=
   DONO_EMAIL=
   ```
3. Preencha:
   - `DATABASE_URL`: no projeto novo, **Connect → Connection string → Transaction pooler** (porta 6543). Troque `[YOUR-PASSWORD]` pela senha do 1.1.
   - `DONO_NOME` e `DONO_EMAIL`: seu nome e o e-mail que você vai usar para entrar.

### 1.3 Criar as tabelas e o básico (terminal, na pasta do projeto)
```
npm run db:migrate:producao
npm run db:preparar:producao
```
- O primeiro comando cria as tabelas e as regras de segurança (RLS).
- O segundo cria você como dono, os caixas PJ/PF/Reserva e as categorias. **Nenhum dado de exemplo.**
- Os dois mostram o endereço do banco antes de rodar. Confira se é o projeto novo.
- Pode rodar de novo sem duplicar nada.

### 1.4 Login (Authentication)
- **Sign In / Providers → Email:**
  - desligue **Allow new users to sign up**. Só o administrador adiciona pessoas, em Usuários;
  - deixe **Confirm email** ligado.
- **Sign In / Providers → senhas (Password):**
  - mínimo de 12 caracteres;
  - exija letras maiúsculas, minúsculas, números e símbolos;
  - ligue **Prevent use of leaked passwords**.
- **Multi-Factor:** confirme que **TOTP** está habilitado. O sistema exige 2FA de todos.
- **URL Configuration** (pendência 20): depois do passo 2, quando houver domínio, coloque:
  - **Site URL:** `https://<domínio>`
  - **Redirect URLs:** `https://<domínio>/entrar/nova-senha`

### 1.5 Seu login
1. Vá em **Authentication → Users → Add user → Create new user**.
2. Use o mesmo e-mail do `DONO_EMAIL`, uma senha sua e marque **Auto Confirm User**.
3. No primeiro acesso, o sistema pede para configurar o 2FA.

### 1.6 Conferências
- **Database → Backups:** aparece o backup diário.
- **Advisors → Security Advisor:** rode a verificação. Não deve haver nenhum item **ERROR**.

## 2. Vercel e domínio (próxima etapa)
- Projeto ligado ao repositório, região `gru1` (São Paulo).
- Variáveis de ambiente do projeto de produção cadastradas no painel.
- Domínio próprio, com HTTPS automático.

## 3. Avisos agendados (pendência 19)
- Chaves VAPID e `CRON_SECRET` no painel da Vercel.
- Agendamento diário de `/api/avisos/enviar`.
- Agendamento diário de `/api/lixeira/limpar` (Bloco A): apaga de vez o que passou do prazo da lixeira. Usa o mesmo `CRON_SECRET`.
- Agendamento de `/api/bancos/sincronizar`, se a conexão com o banco estiver ligada.

## Observação: repositório no GitHub
O projeto ainda não está ligado a nenhum repositório no GitHub. Para a Vercel publicar a cada mudança, é preciso criar um repositório **privado** e enviar o código para ele. A alternativa é publicar pela linha de comando da Vercel, sem GitHub.
