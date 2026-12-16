'use client';
import { startTransition, useActionState } from 'react';
import { pedirDataAcao } from './acoes';

export function FormularioData({ token, datas }: { token: string; datas: string[] }) {
  const [estado, enviar, enviando] = useActionState(pedirDataAcao, {});

  if (estado.ok && !estado.erro) {
    return (
      <div role="status" className="painel">
        <p className="text-xl font-bold">Pedido enviado</p>
        <p className="mt-2 text-texto-suave">{estado.ok}</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        startTransition(() => enviar(dados));
      }}
      className="painel grid gap-4"
    >
      <input type="hidden" name="token" value={token} />
      <label className="block">
        <span className="rotulo">Seu nome ou nome da casa</span>
        <input name="nome" required maxLength={120} autoComplete="name" className="campo" />
      </label>
      <label className="block">
        <span className="rotulo">Cidade do evento</span>
        <input name="cidade" required maxLength={100} autoComplete="address-level2" className="campo" />
      </label>
      <label className="block">
        <span className="rotulo">Data desejada (uma das livres)</span>
        <select name="dataDesejada" required className="campo" defaultValue="">
          <option value="" disabled>
            Escolha o dia
          </option>
          {datas.map((d) => (
            <option key={d} value={d}>
              {`${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="rotulo">Tipo de evento</span>
        <input name="tipoEvento" maxLength={80} className="campo" placeholder="Ex.: rodeio, aniversário, balada" />
      </label>
      <label className="block">
        <span className="rotulo">WhatsApp com DDD</span>
        <input name="whatsapp" required inputMode="tel" autoComplete="tel" className="campo" placeholder="(11) 98765-4321" />
      </label>
      <button type="submit" disabled={enviando} className="botao-principal w-full">
        {enviando ? 'Enviando…' : 'Pedir esta data'}
      </button>
      <p aria-live="polite" className="min-h-5 text-sm font-semibold text-vermelho">
        {estado.erro ?? ''}
      </p>
    </form>
  );
}
