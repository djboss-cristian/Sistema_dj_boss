'use client';
import { useEffect, useState } from 'react';

const tokenDoCaminho = (): string | null => {
  // [token] fica no pathname: /datas/<token>
  const partes = window.location.pathname.split('/');
  return partes[2] ?? null;
};

export function FormularioPedirData() {
  const token = tokenDoCaminho();
  const [datas, setDatas] = useState<string[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [pedindo, setPedindo] = useState(false);
  const [pedidoFeito, setPedidoFeito] = useState(false);
  const [nome, setNome] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [cidade, setCidade] = useState('');
  const [tipoEvento, setTipoEvento] = useState('');
  const [dataSelecionada, setDataSelecionada] = useState('');

  useEffect(() => {
    if (!token) { setErro('Link inválido.'); setCarregando(false); return; }
    fetch(`/datas/${token}/pedido`, { cache: 'no-store' })
      .then((r) => { if (!r.ok) throw new Error(''); return r.json(); })
      .then((json: { datas?: string[] }) => { setDatas(json.datas ?? []); setCarregando(false); })
      .catch(() => { setErro('Este link de datas não existe, venceu ou foi desligado.'); setCarregando(false); });
  }, [token]);

  if (carregando) return (
    <section className="painel" role="status" aria-label="Carregando">Carregando datas…</section>
  );
  if (erro || !datas.length) return (
    <section className="painel" role="alert">
      <p className="font-semibold">{erro ?? 'Não há datas livres nos meses deste link.'}</p>
      <p className="mt-2 text-texto-suave">Peça outro link à produção ou chame pelo WhatsApp.</p>
    </section>
  );
  if (pedidoFeito) return (
    <section className="painel" role="status">
      <p className="text-xl font-bold">Pedido enviado</p>
      <p className="mt-2 text-texto-suave">A gente confirma pelo WhatsApp.</p>
    </section>
  );

  const pedir = async () => {
    if (!nome || !whatsapp || !cidade || !dataSelecionada) return;
    setPedindo(true);
    try {
      const r = await fetch(`/datas/${token}/pedido`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome, whatsapp, cidade, tipoEvento: tipoEvento || undefined, dataDesejada: dataSelecionada }),
      });
      if (!r.ok) { setErro(await r.text()); setPedindo(false); return; }
      setPedidoFeito(true);
    } catch {
      setErro('Não foi possível pedir a data. Tente de novo mais tarde.');
      setPedindo(false);
    }
  };

  return (
    <section className="painel grid gap-3" aria-label="Pedir uma data livre">
      <label className="block">
        <span className="rotulo">Seu nome ou nome da casa</span>
        <input name="nome" value={nome} onChange={(e) => setNome(e.target.value)} required maxLength={120} className="campo" />
      </label>
      <div className="grid gap-4 grid-cols-[1fr_5rem]">
        <label className="block">
          <span className="rotulo">WhatsApp com DDD</span>
          <input name="whatsapp" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} required inputMode="tel" placeholder="(11) 98765-4321" className="campo" />
        </label>
        <label className="block">
          <span className="rotulo">Cidade</span>
          <input name="cidade" value={cidade} onChange={(e) => setCidade(e.target.value)} required maxLength={100} className="campo" />
        </label>
      </div>
      <label className="block">
        <span className="rotulo">Tipo de evento</span>
        <input name="tipoEvento" value={tipoEvento} onChange={(e) => setTipoEvento(e.target.value)} maxLength={80} placeholder="Ex.: rodeio, aniversário, balada" className="campo" />
      </label>
      <label className="block">
        <span className="rotulo">Dia livre</span>
        <select name="data" value={dataSelecionada} onChange={(e) => setDataSelecionada(e.target.value)} className="campo">
          <option value="">Escolha um dia</option>
          {datas.map((d) => (
            <option key={d} value={d}>{d.slice(8, 10)}/{d.slice(5, 7)}/{d.slice(0, 4)}</option>
          ))}
        </select>
      </label>
      <div className="grid gap-2">
        <button type="button" onClick={pedir} disabled={pedindo || !dataSelecionada} className="botao-principal w-full sm:w-auto">
          {pedindo ? 'Enviando…' : 'Pedir esta data'}
        </button>
        {erro && <p className="font-semibold text-vermelho">{erro}</p>}
        <p className="ajuda">Pedir uma data não compromete: a gente confirma por WhatsApp.</p>
      </div>
    </section>
  );
}
