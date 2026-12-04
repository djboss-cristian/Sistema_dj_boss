'use client';
import { useState } from 'react';
import { Formulario, CampoCodigo2FA } from '@/components/formulario';
import { CampoSenha } from '@/app/entrar/formulario-entrar';
import { supabaseNavegador } from '@/lib/supabase/navegador';
import { sairDosOutrosAparelhosAcao, trocarSenhaAcao } from './acoes';

export function TrocarSenha() {
  return (
    <Formulario acao={trocarSenhaAcao} rotulo="Trocar senha" rotuloEnviando="Trocando…">
      <CampoSenha rotulo="Senha atual" nome="atual" autoComplete="current-password" />
      <CampoSenha rotulo="Nova senha" nome="nova" autoComplete="new-password" minLength={10} ajuda="Pelo menos 10 caracteres." />
      <CampoSenha rotulo="Repita a nova senha" nome="confirmar" autoComplete="new-password" minLength={10} />
    </Formulario>
  );
}

/** Encerra aqui as sessões dos outros aparelhos; o servidor já marcou cada um como desconectado. */
export function SairDosOutros() {
  return (
    <Formulario
      acao={async (anterior, dados) => {
        const r = await sairDosOutrosAparelhosAcao(anterior, dados);
        if (!r.erro) await supabaseNavegador().auth.signOut({ scope: 'others' });
        return r;
      }}
      rotulo="Sair dos outros aparelhos"
      rotuloEnviando="Desconectando…"
      variante="secundario"
      limparAoSalvar={false}
    />
  );
}

/** Trocar o app autenticador: confirma o código atual, remove o fator e leva ao cadastro do novo. */
export function TrocarApp2FA() {
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function trocar(dados: FormData) {
    setErro('');
    setEnviando(true);
    const supabase = supabaseNavegador();
    const { data } = await supabase.auth.mfa.listFactors();
    const fator = data?.totp?.[0];
    const codigo = String(dados.get('codigo') ?? '').replace(/\D/g, '');
    if (!fator || codigo.length !== 6) {
      setEnviando(false);
      return setErro('Digite os 6 números do app autenticador.');
    }
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: fator.id, code: codigo });
    if (error) {
      setEnviando(false);
      return setErro('Código incorreto ou vencido. Confira o app e tente de novo.');
    }
    const { error: erroRemover } = await supabase.auth.mfa.unenroll({ factorId: fator.id });
    if (erroRemover) {
      setEnviando(false);
      return setErro('Não foi possível trocar o app. Tente de novo.');
    }
    window.location.href = '/entrar/configurar-2fa';
  }

  return (
    <form action={trocar} className="grid gap-4">
      <CampoCodigo2FA />
      <div className="grid gap-2">
        <button type="submit" className="botao-secundario w-full sm:w-auto" disabled={enviando}>
          {enviando ? 'Conferindo…' : 'Trocar o app autenticador'}
        </button>
        <p aria-live="polite" className="min-h-5 text-sm font-semibold text-vermelho">
          {erro}
        </p>
      </div>
    </form>
  );
}
