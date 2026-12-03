'use client';
import { startTransition, useActionState } from 'react';
import { enviarLeadAcao } from './acoes';

export function FormularioLead({ hoje }: { hoje: string }) {
  const [estado, enviar, enviando] = useActionState(enviarLeadAcao, {});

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
      <label className="block">
        <span className="rotulo">Seu nome ou nome da casa</span>
        <input name="nome" required maxLength={120} autoComplete="name" className="campo" />
      </label>
      <div className="grid gap-4 grid-cols-[1fr_5rem]">
        <label className="block">
          <span className="rotulo">Cidade do evento</span>
          <input name="cidade" required maxLength={100} autoComplete="address-level2" className="campo" />
        </label>
        <label className="block">
          <span className="rotulo">UF</span>
          <input name="uf" maxLength={2} autoComplete="address-level1" className="campo uppercase" placeholder="PR" />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="rotulo">Data desejada</span>
          <input name="dataDesejada" type="date" min={hoje} className="campo" />
        </label>
        <label className="block">
          <span className="rotulo">Tipo de evento</span>
          <input name="tipoEvento" maxLength={80} className="campo" placeholder="Ex.: rodeio, aniversário, balada" />
        </label>
      </div>
      <label className="block">
        <span className="rotulo">WhatsApp com DDD</span>
        <input name="whatsapp" required inputMode="tel" autoComplete="tel" className="campo" placeholder="(11) 98765-4321" />
      </label>
      {/* Campo isca: escondido de pessoas e de leitores de tela; robôs costumam preencher. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Site
          <input name="site" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div className="grid gap-2">
        <button type="submit" disabled={enviando} className="botao-principal w-full sm:w-auto">
          {enviando ? 'Enviando…' : 'Pedir orçamento'}
        </button>
        <p aria-live="polite" className="min-h-5 text-sm">
          {estado.erro && <span className="font-semibold text-vermelho">{estado.erro}</span>}
        </p>
        <p className="ajuda">Usamos estes dados só para responder o seu pedido.</p>
      </div>
    </form>
  );
}
