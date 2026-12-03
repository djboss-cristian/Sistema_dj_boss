'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Campo } from '@/components/formulario';
import { supabaseNavegador } from '@/lib/supabase/navegador';
import { CampoSenha } from '../formulario-entrar';

type Estado = 'abrindo' | 'pronto' | 'link-invalido' | 'feito';

/**
 * Chega aqui pelo link do e-mail de "Esqueci minha senha". Como a conta tem dois fatores,
 * a troca pede também o código do app autenticador.
 */
export default function PaginaNovaSenha() {
  const [estado, setEstado] = useState<Estado>('abrindo');
  const [pedeCodigo, setPedeCodigo] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    const supabase = supabaseNavegador();
    const codigo = new URLSearchParams(window.location.search).get('code');
    (async () => {
      if (codigo) {
        const { error } = await supabase.auth.exchangeCodeForSession(codigo);
        if (error) return setEstado('link-invalido');
        window.history.replaceState(null, '', '/entrar/nova-senha');
      }
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return setEstado('link-invalido');
      const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      setPedeCodigo(nivel?.nextLevel === 'aal2' && nivel.currentLevel !== 'aal2');
      setEstado('pronto');
    })();
  }, []);

  async function salvar(dados: FormData) {
    setErro('');
    const senha = String(dados.get('senha') ?? '');
    if (senha.length < 10) return setErro('Use pelo menos 10 caracteres.');
    if (senha !== String(dados.get('confirmar') ?? '')) return setErro('As duas senhas não são iguais.');
    setEnviando(true);
    const supabase = supabaseNavegador();
    if (pedeCodigo) {
      const { data } = await supabase.auth.mfa.listFactors();
      const fator = data?.totp?.[0];
      const codigo = String(dados.get('codigo') ?? '').replace(/\D/g, '');
      const { error } = fator ? await supabase.auth.mfa.challengeAndVerify({ factorId: fator.id, code: codigo }) : { error: true };
      if (error) {
        setEnviando(false);
        return setErro('Código do app autenticador incorreto ou vencido.');
      }
    }
    const { error } = await supabase.auth.updateUser({ password: senha });
    setEnviando(false);
    if (error) {
      return setErro(/different|same/i.test(error.message) ? 'A nova senha precisa ser diferente da anterior.' : 'Não foi possível trocar a senha. Peça um link novo.');
    }
    await supabase.auth.signOut();
    setEstado('feito');
  }

  return (
    <>
      <h1 className="text-2xl font-bold">Nova senha</h1>
      {estado === 'abrindo' && <p className="ajuda mt-2">Abrindo o link…</p>}
      {estado === 'link-invalido' && (
        <div className="mt-3 grid gap-4">
          <p role="alert" className="rounded-lg border border-vermelho/50 bg-vermelho/10 p-3 text-sm">
            Este link venceu ou já foi usado. Volte à tela de entrar e toque em &quot;Esqueci minha senha&quot; para receber outro.
          </p>
          <Link href="/entrar" className="botao-principal w-full">
            Voltar para entrar
          </Link>
        </div>
      )}
      {estado === 'feito' && (
        <div className="mt-3 grid gap-4">
          <p role="status" className="rounded-lg border border-pasto/40 bg-pasto/10 p-3 text-sm">
            Senha trocada. Entre com a nova senha.
          </p>
          <Link href="/entrar" className="botao-principal w-full">
            Entrar
          </Link>
        </div>
      )}
      {estado === 'pronto' && (
        <>
          <p className="ajuda mb-5 mt-1">Crie uma senha com pelo menos 10 caracteres.</p>
          <form action={salvar} className="grid gap-4">
            <CampoSenha rotulo="Nova senha" nome="senha" autoComplete="new-password" minLength={10} />
            <CampoSenha rotulo="Repita a nova senha" nome="confirmar" autoComplete="new-password" minLength={10} />
            {pedeCodigo && (
              <Campo
                rotulo="Código do app autenticador"
                nome="codigo"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9 ]{6,7}"
                maxLength={7}
                required
              />
            )}
            <button type="submit" className="botao-principal w-full" disabled={enviando}>
              {enviando ? 'Salvando…' : 'Salvar nova senha'}
            </button>
            <p aria-live="polite" className="min-h-5 text-sm font-semibold text-vermelho">
              {erro}
            </p>
          </form>
        </>
      )}
    </>
  );
}
