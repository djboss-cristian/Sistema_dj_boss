'use client';
import { useEffect, useState } from 'react';
import { Campo } from '@/components/formulario';
import { supabaseNavegador } from '@/lib/supabase/navegador';
import { escolherFatorTotp, mensagemErro2fa } from '@/lib/fator-2fa';
import { registrarAparelhoAtual } from '../acoes';

export default function PaginaVerificar() {
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    // Sem app autenticador cadastrado não há código a pedir: vai para o QR.
    supabaseNavegador()
      .auth.mfa.listFactors()
      .then(({ data }) => {
        if (!escolherFatorTotp(data?.totp)) window.location.replace('/entrar/configurar-2fa');
      });
  }, []);

  async function verificar(dados: FormData) {
    setErro('');
    setEnviando(true);
    const supabase = supabaseNavegador();
    const { data } = await supabase.auth.mfa.listFactors();
    // Mais recente entre os verificados: um fator antigo não é escolhido por engano.
    const fator = escolherFatorTotp(data?.totp);
    if (!fator) {
      window.location.href = '/entrar/configurar-2fa';
      return;
    }
    const codigo = String(dados.get('codigo') ?? '').replace(/\D/g, '');
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: fator.id, code: codigo });
    if (error) {
      setEnviando(false);
      setErro(mensagemErro2fa(error));
      return;
    }
    await registrarAparelhoAtual();
    window.location.href = '/';
  }

  return (
    <>
      <h1 className="text-2xl font-bold">Código de segurança</h1>
      <p className="ajuda mb-5 mt-1">Abra o app autenticador no celular e digite os 6 números do DJ Boss.</p>
      <form action={verificar} className="grid gap-4">
        <Campo
          rotulo="Código"
          nome="codigo"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          autoFocus
          required
        />
        <button type="submit" className="botao-principal w-full" disabled={enviando}>
          {enviando ? 'Conferindo…' : 'Confirmar'}
        </button>
        <p aria-live="polite" className="min-h-5 text-sm font-semibold text-vermelho">
          {erro}
        </p>
      </form>
    </>
  );
}
