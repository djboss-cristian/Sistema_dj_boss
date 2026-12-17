'use client';
import { useState, useTransition } from 'react';
import { formatarTelefone } from '@djboss/core';
import type { EnvioPreparado } from '@djboss/crm';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { prepararEnvioAcao, registrarEnvioAcao, removerModeloAcao, salvarModeloAcao } from './acoes';

/**
 * Escolhe o cliente e o modelo, prepara o texto no servidor (dados do show/negociação),
 * mostra a prévia e, ao confirmar, registra o envio e abre o WhatsApp com o texto pronto.
 * Nada é disparado em massa: um cliente e uma conversa por vez.
 */
export function PrepararEnvio({
  clientes,
  modelos,
}: {
  clientes: { id: string; nome: string }[];
  modelos: { id: string; nome: string }[];
}) {
  const [clienteId, setClienteId] = useState('');
  const [modeloId, setModeloId] = useState(modelos[0]?.id ?? '');
  const [envio, setEnvio] = useState<EnvioPreparado | null>(null);
  const [erro, setErro] = useState('');
  const [texto, setTexto] = useState('');
  const [telefone, setTelefone] = useState('');
  const [alvo, setAlvo] = useState('');
  const [link, setLink] = useState('');
  const [resultado, setResultado] = useState<{ erro?: string; ok?: string }>({});
  const [registrando, setRegistrando] = useState(false);
  const [ocupado, iniciar] = useTransition();

  /** Link do WhatsApp com o texto atual (só dígitos, com 55 na frente). */
  function linkDoWhatsApp(): string | null {
    const digitos = telefone.replace(/\D/g, '');
    if (digitos.length < 10 || !texto.trim()) return null;
    const numero = digitos.startsWith('55') ? digitos : `55${digitos}`;
    return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
  }

  async function registrarEAbrir() {
    const url = linkDoWhatsApp();
    if (!url) return setResultado({ erro: 'Informe o telefone (DDD + número) e o texto.' });
    setRegistrando(true);
    setResultado({});
    const f = new FormData();
    f.set('clienteId', envio!.clienteId);
    f.set('modeloId', modeloId);
    f.set('negociacaoId', escolhido?.negociacaoId ?? '');
    f.set('eventoId', escolhido?.eventoId ?? '');
    f.set('texto', texto);
    f.set('telefone', telefone);
    const r = await registrarEnvioAcao({}, f);
    setRegistrando(false);
    setResultado(r);
    if (!r.erro) {
      setLink(url);
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  function preparar() {
    setErro('');
    setLink('');
    iniciar(async () => {
      const r = await prepararEnvioAcao(clienteId, modeloId);
      if (r.erro || !r.envio) return setErro(r.erro ?? 'Não deu para preparar.');
      setEnvio(r.envio);
      setTexto(r.envio.texto);
      setTelefone(r.envio.telefone ?? '');
      setAlvo(r.envio.alvos[0] ? JSON.stringify(r.envio.alvos[0]) : '');
    });
  }

  if (!clientes.length || !modelos.length) {
    return (
      <p className="painel text-texto-suave">
        {clientes.length ? 'Nenhum modelo de mensagem ainda. Crie um abaixo.' : 'Nenhum cliente na sua carteira ainda.'}
      </p>
    );
  }

  const escolhido = alvo ? (JSON.parse(alvo) as { negociacaoId: string | null; eventoId: string | null; rotulo: string }) : null;

  return (
    <section className="painel" aria-labelledby="t-envio">
      <h2 id="t-envio" className="text-xl font-bold">
        Enviar mensagem
      </h2>
      <p className="ajuda mt-1">
        Um cliente por vez: o texto é montado com os dados da negociação ou do próximo show, o envio fica registrado na linha do tempo e o WhatsApp abre com a mensagem pronta.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="rotulo">Cliente</span>
          <select className="campo" value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
            <option value="">Escolha o cliente</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="rotulo">Modelo</span>
          <select className="campo" value={modeloId} onChange={(e) => setModeloId(e.target.value)}>
            {modelos.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button type="button" className="botao-secundario mt-3" disabled={!clienteId || ocupado} onClick={preparar}>
        {ocupado ? 'Preparando…' : 'Preparar mensagem'}
      </button>
      {erro && (
        <p role="alert" className="mt-2 font-semibold text-vermelho">
          {erro}
        </p>
      )}

      {envio && (
        <div className="mt-4 grid gap-3 border-t border-borda pt-4">
          <p className="font-semibold">{envio.clienteNome}</p>
          {envio.alvos.length > 0 ? (
            <label className="block">
              <span className="rotulo">Sobre</span>
              <select className="campo" value={alvo} onChange={(e) => setAlvo(e.target.value)}>
                {envio.alvos.map((a) => (
                  <option key={`${a.negociacaoId ?? ''}-${a.eventoId ?? ''}`} value={JSON.stringify(a)}>
                    {a.rotulo}
                  </option>
                ))}
              </select>
              <span className="ajuda mt-1 block">O texto foi montado com o primeiro da lista. Escolhido outro, prepare de novo para atualizar os campos.</span>
            </label>
          ) : (
            <p className="ajuda">Sem show ou negociação deste cliente: data e valor saem vazios no texto.</p>
          )}
          <Campo rotulo="Telefone (DDD + número)" nome="telefonePreview" value={telefone} onChange={(e) => setTelefone(e.target.value)} inputMode="tel" />
          {telefone && <p className="ajuda -mt-2">{formatarTelefone(telefone)}</p>}
          <label className="block">
            <span className="rotulo">Texto</span>
            <textarea className="campo py-2" rows={5} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={2000} />
          </label>
          <div className="grid gap-2">
            <button type="button" className="botao-principal w-fit" disabled={registrando} onClick={registrarEAbrir}>
              {registrando ? 'Registrando…' : 'Registrar envio e abrir o WhatsApp'}
            </button>
            {resultado.erro && (
              <p role="alert" className="font-semibold text-vermelho">
                {resultado.erro}
              </p>
            )}
            {resultado.ok && <p className="text-sm font-semibold text-pasto">{resultado.ok}</p>}
            {link && (
              <a href={link} target="_blank" rel="noopener noreferrer" className="botao-secundario w-fit">
                Abrir no WhatsApp
              </a>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** Editar os modelos: o texto usa {contratante}, {data}, {cidade} e {valor}. */
export function ModelosDeMensagem({ modelos }: { modelos: { id: string; nome: string; texto: string }[] }) {
  return (
    <section className="painel" aria-labelledby="t-modelos">
      <h2 id="t-modelos" className="text-xl font-bold">
        Modelos
      </h2>
      <p className="ajuda mt-1">Use {'{contratante}'}, {'{data}'}, {'{cidade}'} e {'{valor}'}: são trocados pelos dados do cliente e do show.</p>
      <ul className="mt-3 divide-y divide-borda">
        {modelos.map((m) => (
          <li key={m.id} className="py-3">
            <details>
              <summary className="cursor-pointer font-semibold">
                {m.nome} <span className="font-normal text-texto-suave">· {m.texto.slice(0, 60)}{m.texto.length > 60 ? '…' : ''}</span>
              </summary>
              <Formulario acao={salvarModeloAcao} rotulo="Salvar modelo" limparAoSalvar={false} className="mt-2 grid gap-2">
                <input type="hidden" name="id" value={m.id} />
                <Campo rotulo="Nome" nome="nome" defaultValue={m.nome} required maxLength={80} />
                <label className="block">
                  <span className="rotulo">Texto</span>
                  <textarea name="texto" defaultValue={m.texto} rows={4} required maxLength={2000} className="campo py-2" />
                </label>
              </Formulario>
              <details className="mt-2">
                <summary className="cursor-pointer text-sm font-semibold text-vermelho">Remover modelo</summary>
                <Formulario acao={removerModeloAcao} rotulo={`Remover ${m.nome}`} variante="perigo" className="mt-2">
                  <input type="hidden" name="id" value={m.id} />
                </Formulario>
              </details>
            </details>
          </li>
        ))}
      </ul>
      <div className="mt-4 border-t border-borda pt-4">
        <h3 className="font-bold">Novo modelo</h3>
        <Formulario acao={salvarModeloAcao} rotulo="Criar modelo" className="mt-2 grid gap-2">
          <Campo rotulo="Nome" nome="nome" required maxLength={80} />
          <label className="block">
            <span className="rotulo">Texto</span>
            <textarea name="texto" rows={4} required maxLength={2000} className="campo py-2" placeholder="Olá, {contratante}! …" />
          </label>
        </Formulario>
      </div>
    </section>
  );
}
