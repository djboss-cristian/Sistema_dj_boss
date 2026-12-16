'use client';
import { useEffect, useState } from 'react';
import { Campo } from '@/components/formulario';
import { supabaseNavegador } from '@/lib/supabase/navegador';
import { escolherFatorTotp } from '@/lib/fator-2fa';
import { registrarAparelhoAtual } from '../acoes';

type Cadastro = { fatorId: string; qr: string; segredo: string };

/** Primeiro acesso: liga o app autenticador à conta. Sem isso, ninguém entra. */
export default function PaginaConfigurar2FA() {
  const [cadastro, setCadastro] = useState<Cadastro | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    (async () => {
      const supabase = supabaseNavegador();
      const { data: fatores } = await supabase.auth.mfa.listFactors();
      if (escolherFatorTotp(fatores?.totp)) {
        window.location.href = '/entrar/verificar';
        return;
      }
      // Remove tentativas anteriores que não foram concluídas.
      for (const f of fatores?.all ?? []) {
        if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'DJ Boss' });
      if (error || !data) {
        setErro('Não foi possível iniciar a configuração. Recarregue a página.');
        return;
      }
      setCadastro({ fatorId: data.id, qr: data.totp.qr_code, segredo: data.totp.secret });
    })();
  }, []);

  async function confirmar(dados: FormData) {
    if (!cadastro) return;
    setErro('');
    setEnviando(true);
    const codigo = String(dados.get('codigo') ?? '').replace(/\D/g, '');
    const { error } = await supabaseNavegador().auth.mfa.challengeAndVerify({ factorId: cadastro.fatorId, code: codigo });
    if (error) {
      setEnviando(false);
      setErro('Código incorreto. Confira se o app mostra a conta DJ Boss e tente de novo.');
      return;
    }
    await registrarAparelhoAtual();
    window.location.href = '/';
  }

  return (
    <>
      <h1 className="text-2xl font-bold">Proteja sua conta</h1>
      <p className="ajuda mb-5 mt-1">
        O DJ Boss exige um segundo passo no login. Instale um app autenticador (Google Authenticator, Microsoft
        Authenticator ou 1Password), leia o código abaixo e digite os 6 números que aparecerem.
      </p>
      {cadastro ? (
        <div className="grid gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cadastro.qr} alt="Código QR para o app autenticador" className="mx-auto size-48 rounded-lg bg-white p-2" />
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold">Não consigo ler o código</summary>
            <p className="mt-2 text-texto-suave">Digite esta chave no app:</p>
            <code className="mt-1 block break-all rounded bg-superficie-2 p-2">{cadastro.segredo}</code>
          </details>
          <form action={confirmar} className="grid gap-4">
            <Campo rotulo="Código do app" nome="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required />
            <button type="submit" className="botao-principal w-full" disabled={enviando}>
              {enviando ? 'Conferindo…' : 'Ativar e entrar'}
            </button>
          </form>
        </div>
      ) : (
        !erro && <p className="ajuda">Preparando…</p>
      )}
      <p aria-live="polite" className="mt-2 min-h-5 text-sm font-semibold text-vermelho">
        {erro}
      </p>
    </>
  );
}
