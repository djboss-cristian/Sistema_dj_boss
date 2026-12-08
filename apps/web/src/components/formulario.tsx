'use client';
import { startTransition, useActionState, useEffect, useRef } from 'react';

type Resultado = { erro?: string; ok?: string };
type Acao = (anterior: Resultado, dados: FormData) => Promise<Resultado>;

/** Formulário padrão: mostra o erro em linguagem simples e confirma quando salva. */
export function Formulario({
  acao,
  children,
  rotulo,
  rotuloEnviando = 'Salvando…',
  variante = 'principal',
  limparAoSalvar = true,
  className,
  classeBotao,
}: {
  acao: Acao;
  children?: React.ReactNode;
  rotulo: string;
  rotuloEnviando?: string;
  variante?: 'principal' | 'secundario' | 'perigo';
  limparAoSalvar?: boolean;
  className?: string;
  /** Classes extras do botão (ex.: deixar quebrar linha quando o rótulo é longo). */
  classeBotao?: string;
}) {
  const [estado, enviar, enviando] = useActionState(acao, {});
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (estado.ok && limparAoSalvar) ref.current?.reset();
  }, [estado, limparAoSalvar]);

  // Envio por onSubmit (e não por action) para o React não limpar os campos
  // quando o servidor recusa: a pessoa corrige só o que estava errado.
  function aoEnviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dados = new FormData(e.currentTarget);
    startTransition(() => enviar(dados));
  }

  return (
    <form ref={ref} onSubmit={aoEnviar} className={className ?? 'grid gap-4'}>
      {children}
      <div className="grid min-w-0 gap-2">
        <Enviar rotulo={rotulo} rotuloEnviando={rotuloEnviando} variante={variante} enviando={enviando} classeExtra={classeBotao} />
        <p aria-live="polite" className="min-h-5 text-sm">
          {estado.erro && <span className="font-semibold text-vermelho">{estado.erro}</span>}
          {estado.ok && !estado.erro && <span className="font-semibold text-pasto">{estado.ok}</span>}
        </p>
      </div>
    </form>
  );
}

function Enviar({
  rotulo,
  rotuloEnviando,
  variante,
  enviando: pending,
  classeExtra,
}: {
  rotulo: string;
  rotuloEnviando: string;
  variante: string;
  enviando: boolean;
  classeExtra?: string;
}) {
  const classe = variante === 'perigo' ? 'botao-perigo' : variante === 'secundario' ? 'botao-secundario' : 'botao-principal';
  return (
    <button type="submit" disabled={pending} className={`${classe} w-full sm:w-auto${classeExtra ? ` ${classeExtra}` : ''}`}>
      {pending ? rotuloEnviando : rotulo}
    </button>
  );
}

export function Campo({
  rotulo,
  nome,
  ajuda,
  ...props
}: { rotulo: string; nome: string; ajuda?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="rotulo">{rotulo}</span>
      <input name={nome} className="campo" {...props} />
      {ajuda && <span className="ajuda mt-1 block">{ajuda}</span>}
    </label>
  );
}

export function Escolha({
  rotulo,
  nome,
  opcoes,
  ajuda,
  ...props
}: {
  rotulo: string;
  nome: string;
  opcoes: { valor: string; texto: string }[];
  ajuda?: string;
} & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <label className="block">
      <span className="rotulo">{rotulo}</span>
      <select name={nome} className="campo" {...props}>
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </select>
      {ajuda && <span className="ajuda mt-1 block">{ajuda}</span>}
    </label>
  );
}

/** Campo do código de 6 números do app autenticador, para ações sensíveis. */
export function CampoCodigo2FA() {
  return (
    <Campo
      rotulo="Código do app autenticador"
      nome="codigo"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9 ]{6,7}"
      maxLength={7}
      required
      ajuda="Ação sensível: confirme com os 6 números que aparecem no app agora."
    />
  );
}
