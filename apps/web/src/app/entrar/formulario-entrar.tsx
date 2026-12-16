'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Campo } from '@/components/formulario';
import { Turnstile, executarTurnstile } from '@/components/turnstile';
import { supabaseNavegador } from '@/lib/supabase/navegador';
import { verificarTurnstileAntesDoLogin } from './acoes';

const CHAVE_LEMBRAR = 'djb_lembrar_login';

/** Botão de olho para mostrar ou esconder o que foi digitado num campo de senha. */
export function CampoSenha({
  rotulo,
  nome,
  autoComplete,
  ajuda,
  minLength,
}: {
  rotulo: string;
  nome: string;
  autoComplete: string;
  ajuda?: string;
  minLength?: number;
}) {
  const [visivel, setVisivel] = useState(false);
  return (
    <label className="block">
      <span className="rotulo">{rotulo}</span>
      <span className="relative block">
        <input
          name={nome}
          type={visivel ? 'text' : 'password'}
          autoComplete={autoComplete}
          required
          minLength={minLength}
          className="campo pr-24"
          autoCapitalize="none"
          spellCheck={false}
        />
        <button
          type="button"
          onClick={() => setVisivel((v) => !v)}
          aria-pressed={visivel}
          className="absolute inset-y-1 right-1 rounded-md px-3 text-sm font-semibold text-texto-suave hover:bg-superficie-2"
        >
          {visivel ? 'Ocultar' : 'Mostrar'}
          <span className="sr-only"> senha</span>
        </button>
      </span>
      {ajuda && <span className="ajuda mt-1 block">{ajuda}</span>}
    </label>
  );
}

export function FormularioEntrar({ sairAntes, soNesteAparelho = false }: { sairAntes: boolean; soNesteAparelho?: boolean }) {
  const router = useRouter();
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [lembrar, setLembrar] = useState(true);
  const [email, setEmail] = useState('');
  // Em localhost o widget do Turnstile não roda (a sitekey é atrelada ao domínio de
  // produção). O servidor só dispensa o token no host local; em produção continua exigindo.
  const [ehLocal, setEhLocal] = useState(false);
  // O token do widget é só um sinal de "carregou"; o token usado é sempre um novo,
  // pedido no envio (token do Turnstile é de uso único).
  const [turnstileErro, setTurnstileErro] = useState<string | null>(null);

  function onTurnstileVerify() {
    setTurnstileErro(null);
  }
  function onTurnstileErro(msg: string) {
    setTurnstileErro(msg);
  }

  useEffect(() => {
    setEhLocal(['localhost', '127.0.0.1', '[::1]', '::1'].includes(window.location.hostname));
    // Quem chegou aqui sem cadastro ativo tem a sessão encerrada.
    // Aparelho desconectado ou desconhecido: sai só deste aparelho, sem derrubar os outros.
    if (sairAntes) supabaseNavegador().auth.signOut(soNesteAparelho ? { scope: 'local' } : undefined);
    try {
      const salvo = JSON.parse(localStorage.getItem(CHAVE_LEMBRAR) ?? 'null') as { lembrar: boolean; email: string } | null;
      if (salvo) {
        setLembrar(salvo.lembrar);
        if (salvo.lembrar) setEmail(salvo.email);
      }
    } catch {
      /* sem armazenamento: segue sem lembrar */
    }
  }, [sairAntes, soNesteAparelho]);

  async function entrar(dados: FormData) {
    setErro('');
    setAviso('');
    setEnviando(true);
    const emailDigitado = String(dados.get('email') ?? '').trim();
    const senha = String(dados.get('senha') ?? '');
    const supabase = supabaseNavegador();

    // Token novo a cada tentativa + validação NO SERVIDOR (siteverify) antes de entrar.
    // Sem a chave secreta no servidor, a ação aprova (o widget também não aparece).
    // Uma verificação só: o token é de uso único, então não o repassamos ao Supabase
    // (o captcha oficial dele está desligado; se um dia for ligado, esta etapa sai).
    const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    // No host local o widget não roda: não tenta (evita espera e erro enganoso).
    if (siteKey && !ehLocal) {
      let tokenParaValidar: string;
      try {
        tokenParaValidar = await executarTurnstile(siteKey);
      } catch (e) {
        setEnviando(false);
        setErro(e instanceof Error ? e.message : 'Verificação de segurança falhou.');
        return;
      }
      const check = await verificarTurnstileAntesDoLogin(tokenParaValidar);
      if (!check.ok) {
        setEnviando(false);
        setErro(check.erro ?? 'Verificação de segurança falhou.');
        return;
      }
    }

    const { error } = await supabase.auth.signInWithPassword({ email: emailDigitado, password: senha });
    if (error) {
      setEnviando(false);
      setErro('E-mail ou senha incorretos.');
      return;
    }
    try {
      // O app guarda só o e-mail e a escolha. A senha fica com o gerenciador de senhas do navegador.
      localStorage.setItem(CHAVE_LEMBRAR, JSON.stringify({ lembrar, email: lembrar ? emailDigitado : '' }));
      const PC = (window as unknown as { PasswordCredential?: new (d: { id: string; password: string; name?: string }) => Credential }).PasswordCredential;
      if (lembrar && PC && navigator.credentials) {
        await navigator.credentials.store(new PC({ id: emailDigitado, password: senha, name: emailDigitado }));
      }
    } catch {
      /* o navegador pode recusar: o login segue normal */
    }
    // Já tem app autenticador cadastrado: pede o código. Senão, mostra o QR.
    const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    router.replace(nivel?.nextLevel === 'aal2' ? '/entrar/verificar' : '/entrar/configurar-2fa');
  }

  async function esqueci() {
    setErro('');
    setAviso('');
    const alvo = (document.querySelector<HTMLInputElement>('input[name="email"]')?.value ?? '').trim();
    if (!/^\S+@\S+\.\S+$/.test(alvo)) {
      setErro('Digite seu e-mail no campo acima e toque de novo em "Esqueci minha senha".');
      return;
    }
    setEnviando(true);
    await supabaseNavegador().auth.resetPasswordForEmail(alvo, { redirectTo: `${window.location.origin}/entrar/nova-senha` });
    setEnviando(false);
    // Mesma mensagem com ou sem cadastro, para não revelar quais e-mails existem.
    setAviso(`Se ${alvo} tiver acesso ao DJ Boss, chega em instantes um e-mail com o link para criar uma nova senha. Confira também o spam.`);
  }

  return (
    <form action={entrar} className="grid gap-4">
      <Campo
        rotulo="E-mail"
        nome="email"
        type="email"
        autoComplete="username"
        required
        value={email}
        onChange={(e) => setEmail(e.currentTarget.value)}
      />
      {process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && !ehLocal && (
        <Turnstile
          siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
          onVerify={onTurnstileVerify}
          onError={onTurnstileErro}
        />
      )}
      {turnstileErro && (
        <p className="text-sm font-semibold text-vermelho" role="alert">
          {turnstileErro}
        </p>
      )}
      <div>
        <CampoSenha rotulo="Senha" nome="senha" autoComplete={lembrar ? 'current-password' : 'off'} />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
          <label className="flex min-h-10 cursor-pointer items-center gap-2">
            <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.currentTarget.checked)} className="h-5 w-5 accent-acento" />
            Salvar senha neste aparelho
          </label>
          <button type="button" onClick={esqueci} disabled={enviando} className="min-h-10 font-semibold text-texto-suave underline hover:text-texto">
            Esqueci minha senha
          </button>
        </div>
      </div>
      <button type="submit" className="botao-principal w-full" disabled={enviando}>
        {enviando ? 'Aguarde…' : 'Entrar'}
      </button>
      <p aria-live="polite" className="min-h-5 text-sm font-semibold text-vermelho">
        {erro}
      </p>
      {aviso && (
        <p role="status" className="-mt-3 rounded-xl border border-verde/40 bg-verde/10 p-3 text-sm">
          {aviso}
        </p>
      )}
    </form>
  );
}
