# Ações manuais para publicar: passo a passo detalhado

Ordem pensada por dependência: **Supabase → GitHub → Vercel → domínio na Vercel → Cloudflare (DNS) → voltar ao Supabase (URL do domínio) → redeploy e conferências**.
Regra: senhas e chaves vão direto nos painéis ou no `.env.producao.local`. Nunca em chat.

---

## Etapa 0. Conferência do banco de produção

Antes de tudo, confirme que a `DATABASE_URL` do `apps/web/.env.producao.local` aponta para o projeto certo.

1. Abra https://supabase.com/dashboard e entre no projeto que está na sua `DATABASE_URL`.
   - O último terminal mostrou `db.xyeauopqhnqaftfwmxro.supabase.co`. Confirme se esse é mesmo o `djboss-producao`.
2. Em **Settings → Database**, veja o campo **Host**. Tem que bater com o host da sua `DATABASE_URL`.
3. Se não bater, copie a connection string certa (**Connect → Transaction pooler, porta 6543**), cole no arquivo e rode de novo no terminal:
   ```
   npm run db:migrate:producao
   npm run db:preparar:producao
   ```
   Pode rodar mais de uma vez sem duplicar nada.

Me devolva: "ok" se bateu, ou o host que aparece no painel (host não é segredo; a senha não me mande).

---

## Etapa 1. Supabase: acesso e segurança

URL base: https://supabase.com/dashboard

### 1.1 Criar o seu login
1. Projeto → **Authentication → Users → Add user → Create new user**.
2. E-mail: o mesmo `DONO_EMAIL` do `.env.producao.local` (já cadastrado como dono pelo script).
3. Senha forte (guarde no gerenciador de senhas) e marque **Auto Confirm User**.
4. Resultado esperado: você aparece na lista de usuários com status confirmado.
5. No primeiro acesso ao sistema, ele pede para configurar o 2FA (TOTP).

### 1.2 Fechar o cadastro aberto
1. **Authentication → Sign In / Providers → Email**.
2. Desligue **Allow new users to sign up** (só o administrador cria pessoas, pela tela Usuários).
3. Mantenha **Confirm email** ligado.

### 1.3 Regras de senha
1. Ainda em **Email → Password** (ou **Authentication → Policies**).
2. Mínimo 12 caracteres; exigir maiúsculas, minúsculas, números e símbolos.
3. Ligue **Prevent use of leaked passwords**.

### 1.4 2FA
1. **Authentication → Multi-Factor**: confirme que **TOTP** está habilitado.

### 1.5 SMTP próprio (e-mails de acesso)
Sem isto, os e-mails saem pelo servidor padrão do Supabase (limite baixo, cai em spam).
1. Escolha um serviço de e-mail (Resend, Brevo, Gmail com app password etc.).
2. **Project Settings → Authentication → SMTP Settings → Enable Custom SMTP**.
3. Preencha host, porta (587 ou 465), usuário, senha, remetente e nome do remetente.
4. Me devolva: o nome do provedor escolhido (a senha fica no painel).

### 1.6 Redirect URLs (parte 1: localhost)
1. **Authentication → URL Configuration**.
2. Em **Redirect URLs**, adicione `http://localhost:3000/entrar/nova-senha`.
3. A URL do domínio entra na Etapa 6, quando ele existir.

### 1.7 Conferências
1. **Database → Backups**: deve aparecer o backup diário (plano Pro).
2. **Advisors → Security Advisor** → rodar. Não pode haver item **ERROR**.
3. **Advisors → Performance Advisor** (opcional): anote os avisos.

Me devolva: "ok" + qualquer aviso ERROR que aparecer.

---

## Etapa 2. GitHub: repositório privado

Você pode me pedir para fazer o push depois que o repositório existir.

1. Abra https://github.com/new.
2. **Repository name:** `dj-boss-sistema` (ou o nome que preferir).
3. Marque **Private**.
4. Não marque README, .gitignore nem licença (o projeto já tem).
5. Clique em **Create repository**.
6. Copie a URL `https://github.com/<seu-usuario>/<repo>.git`.
7. Me devolva a URL: eu adiciono o remoto e envio a branch atual.

Resultado esperado: repositório vazio criado, e depois a branch `bloco-c-extras` visível no GitHub.

---

## Etapa 3. Vercel: projeto e variáveis

URL base: https://vercel.com/dashboard

### 3.1 Importar o projeto
1. **Add New → Project**.
2. Escolha o repositório do GitHub da Etapa 2 (autorize a Vercel se pedir).
3. Configure:
   - **Framework Preset:** Next.js (detecta sozinho);
   - **Root Directory:** `apps/web`;
   - **Region:** `gru1` (São Paulo), em Settings → Functions depois do import, se não aparecer antes.
4. Ainda não clique em Deploy se puder preencher as variáveis primeiro (senão, clique e faça o redeploy depois).

### 3.2 Variáveis de ambiente
1. **Settings → Environment Variables** → adicione cada uma para **Production** (e **Preview** se quiser testar antes).
2. Valores vêm do `apps/web/.env.producao.local` (copie e cole direto, sem passar por mim).

Lista obrigatória:
```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
SUPABASE_SECRET_KEY
DATABASE_URL
DONO_NOME
DONO_EMAIL
NEXT_PUBLIC_MINUTOS_INATIVIDADE
NEXT_PUBLIC_VAPID_PUBLIC_KEY
VAPID_PUBLIC_KEY
VAPID_PRIVATE_KEY
VAPID_SUBJECT
CRON_SECRET
ANTHROPIC_API_KEY
```

Opcionais (só quando tiver):
```
PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET, PLUGGY_API_URL
INTER_CLIENT_ID, INTER_CLIENT_SECRET, INTER_CERT, INTER_KEY, INTER_CONTA, INTER_API_URL
SICREDI_* 
RESEND_API_KEY, EMAIL_REMETENTE
```

3. Resultado esperado: a lista da Vercel igual à do arquivo local.

### 3.3 Deploy
1. **Deployments → Redeploy** (a Vercel avisa "A new deployment is needed for changes to take effect").
2. Abra a URL do deploy (`https://<projeto>.vercel.app`) e confirme que o login carrega.
3. Se o build falhar, me mande o erro do log.

### 3.4 Crons
O `vercel.json` já agenda as rotinas; elas só rodam em produção depois do deploy com `CRON_SECRET`. Confira em **Settings → Cron Jobs** se aparecem:
- `/api/lixeira/limpar` (06:00 UTC)
- `/api/bancos/sincronizar` (09:00 UTC)
- `/api/avisos/enviar` (11:00 UTC)

Me devolva: a URL do deploy e "ok" (ou o erro).

---

## Etapa 4. Domínio na Vercel

1. **Settings → Domains → Add**.
2. Digite o domínio (ex.: `sistema.djboss.com.br`) e confirme.
3. A Vercel mostra os registros DNS que você precisa criar (normalmente um **A** para o apex ou **CNAME** para subdomínio). Anote-os.
4. Se o domínio for a raiz (`djboss.com.br`), a Vercel pode pedir também um registro TXT de verificação.

Me devolva: os registros DNS que a Vercel mostrou.

---

## Etapa 5. Cloudflare: DNS

1. Abra https://dash.cloudflare.com e entre no domínio.
2. **DNS → Records → Add record**:
   - tipo e nome/valor exatamente como a Vercel indicou (ex.: `CNAME sistema → cname.vercel-dns.com`);
   - **Proxy status:** deixe **DNS only** (nuvem cinza) na primeira vez. Com proxy laranja, o SSL pode dar loop; depois de funcionar, você pode ligar o proxy se quiser.
3. Se a Vercel pedir TXT, adicione também.
4. Volte na Vercel (Domains) e espere o status ficar **Valid Configuration** (pode levar de minutos a algumas horas).
5. **SSL/TLS** no Cloudflare: modo **Full** ou **Full (strict)** se o proxy estiver ligado.

Me devolva: "ok" quando a Vercel mostrar o domínio válido.

---

## Etapa 6. Voltar ao Supabase: URL do domínio

Com o domínio funcionando:
1. **Authentication → URL Configuration**.
2. **Site URL:** `https://<seu-dominio>`
3. **Redirect URLs:** adicionar `https://<seu-dominio>/entrar/nova-senha` (mantendo a de localhost).

Me devolva: "ok".

---

## Etapa 7. Teste final de ponta a ponta

1. Abra `https://<seu-dominio>`.
2. Entre com o e-mail do dono → configure o 2FA → crie uma senha de app se pedir.
3. Nunca use "Esqueci a senha" antes da Etapa 6 estar feita.
4. Instale como app (PWA): no celular, "Adicionar à tela inicial"; no Chrome desktop, o ícone de instalar.
5. Ative os avisos push (precisa das chaves VAPID + HTTPS).
6. Me devolva: "ok" + qualquer tela com erro.

---

## Depois disso (não bloqueia o uso)

- **Parecer jurídico** antes de importar dados reais (pendência 11) → libera System One (24/25).
- **Pluggy** (15/27), **Inter** (16), **Sicredi** (17), **Viacredi OFX** (18): chaves bancárias.
- **Resend** para e-mail dos relatórios + cron das 9h.
- **Onboarding real:** perfis das pessoas, saldos de abertura de cada conta/cartão.
- **Rotacionar** a senha do banco e as chaves que passaram por conversa.
