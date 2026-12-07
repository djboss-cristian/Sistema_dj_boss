'use client';
import { useState } from 'react';

/** Quem pode entrar nas listas. Só id e nome: o CPF nunca chega aqui. */
export interface OpcaoPessoa {
  pessoaId: string | null;
  nome: string;
  rotulo: string;
  grupo: 'equipe' | 'outras';
}
export interface TipoQuarto {
  valor: string;
  texto: string;
  vagas: number | null;
}
interface LinhaVoo {
  nome: string;
  origem: string;
  voo: string;
  codigo: string;
  cartao: string;
  pessoaId?: string;
}
interface HospedeEditavel {
  nome: string;
  pessoaId?: string;
}
interface QuartoEditavel {
  tipo: string;
  nomeOutro: string;
  vagas: number | '';
  hospedes: HospedeEditavel[];
}

const VAGAS_MAXIMAS_OUTRO = 50;
const NOME_LIVRE = '';

/** Valor do seletor: o id da pessoa, "n:<nome>" para quem só tem nome, ou vazio para nome livre. */
function valorDoSeletor(item: HospedeEditavel, opcoes: OpcaoPessoa[]): string {
  if (item.pessoaId) return item.pessoaId;
  const so = opcoes.find((o) => o.pessoaId === null && o.nome === item.nome);
  return so ? `n:${so.nome}` : NOME_LIVRE;
}

/** Escolha da pessoa: equipe do show primeiro, depois as outras, e nome livre. */
function SeletorDePessoa({
  item,
  opcoes,
  rotulo,
  aoMudar,
}: {
  item: HospedeEditavel;
  opcoes: OpcaoPessoa[];
  rotulo: string;
  aoMudar: (novo: HospedeEditavel) => void;
}) {
  const valor = valorDoSeletor(item, opcoes);
  // Pessoa que saiu da lista (lixeira): segue com o nome guardado, sem id de pessoa válido.
  const foraDaLista = !!item.pessoaId && !opcoes.some((o) => o.pessoaId === item.pessoaId);
  const equipe = opcoes.filter((o) => o.grupo === 'equipe');
  const outras = opcoes.filter((o) => o.grupo === 'outras');
  const chave = (o: OpcaoPessoa) => o.pessoaId ?? `n:${o.nome}`;
  function escolher(v: string) {
    if (v === NOME_LIVRE) return aoMudar({ nome: valor === NOME_LIVRE ? item.nome : '' });
    if (foraDaLista && v === item.pessoaId) return aoMudar(item);
    const o = opcoes.find((x) => chave(x) === v);
    if (o) aoMudar(o.pessoaId ? { pessoaId: o.pessoaId, nome: o.nome } : { nome: o.nome });
  }
  return (
    <div className="grid gap-2">
      <select value={foraDaLista ? (item.pessoaId as string) : valor} onChange={(e) => escolher(e.target.value)} className="campo" aria-label={rotulo}>
        <option value={NOME_LIVRE}>Escrever um nome</option>
        {foraDaLista && <option value={item.pessoaId}>{item.nome} (cadastro apagado)</option>}
        {equipe.length > 0 && (
          <optgroup label="Equipe do show">
            {equipe.map((o) => (
              <option key={chave(o)} value={chave(o)}>
                {o.rotulo}
              </option>
            ))}
          </optgroup>
        )}
        {outras.length > 0 && (
          <optgroup label="Outras pessoas">
            {outras.map((o) => (
              <option key={chave(o)} value={chave(o)}>
                {o.rotulo}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      {valor === NOME_LIVRE && !foraDaLista && (
        <input value={item.nome} onChange={(e) => aoMudar({ nome: e.target.value })} className="campo" placeholder="Nome" aria-label={`${rotulo}: nome`} maxLength={200} />
      )}
    </div>
  );
}

/** Flight list: uma pessoa por voo. O formulário envia tudo num campo só (JSON). */
export function EditorDeVoos({ chave, rotulo, inicial, opcoes }: { chave: string; rotulo: string; inicial: LinhaVoo[]; opcoes: OpcaoPessoa[] }) {
  const [linhas, setLinhas] = useState<LinhaVoo[]>(inicial);
  const muda = (i: number, parte: Partial<LinhaVoo>) => setLinhas((l) => l.map((x, j) => (j === i ? { ...x, ...parte } : x)));
  return (
    <fieldset className="grid gap-2">
      <legend className="rotulo">{rotulo}</legend>
      <input type="hidden" name={`${chave}_json`} value={JSON.stringify(linhas)} />
      {linhas.map((v, i) => (
        <div key={i} className="grid gap-2 rounded-xl border border-borda p-2 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <SeletorDePessoa
              item={{ nome: v.nome, pessoaId: v.pessoaId }}
              opcoes={opcoes}
              rotulo={`Pessoa do voo ${i + 1}`}
              aoMudar={(n) => muda(i, { nome: n.nome, pessoaId: n.pessoaId })}
            />
          </div>
          <input value={v.origem} onChange={(e) => muda(i, { origem: e.target.value })} className="campo" placeholder="Origem: GRU" aria-label={`Origem, voo ${i + 1}`} maxLength={200} />
          <input value={v.voo} onChange={(e) => muda(i, { voo: e.target.value })} className="campo" placeholder="Voo: LA 3456, 05/12 14:10" aria-label={`Voo ${i + 1}`} maxLength={200} />
          <input value={v.codigo} onChange={(e) => muda(i, { codigo: e.target.value })} className="campo" placeholder="Código de embarque: ABC123" aria-label={`Código de embarque, voo ${i + 1}`} maxLength={200} />
          <input
            value={v.cartao}
            onChange={(e) => muda(i, { cartao: e.target.value })}
            className="campo"
            placeholder="Link do cartão: https://…"
            aria-label={`Link do cartão de embarque, voo ${i + 1}`}
            inputMode="url"
            maxLength={200}
          />
          <button type="button" onClick={() => setLinhas((l) => l.filter((_, j) => j !== i))} className="botao-secundario min-h-10 sm:col-span-2">
            Remover voo
          </button>
        </div>
      ))}
      <button type="button" onClick={() => setLinhas((l) => [...l, { nome: '', origem: '', voo: '', codigo: '', cartao: '' }])} className="botao-secundario min-h-10">
        Adicionar voo
      </button>
      <p className="ajuda">Escolha a pessoa na lista ou escreva um nome. O CPF e o nascimento entram só no arquivo editável. O link do cartão é opcional e começa com https://.</p>
    </fieldset>
  );
}

/** Room list: quartos sem limite, com tipo, vagas e hóspedes até o limite de vagas. */
export function EditorDeQuartos({ chave, rotulo, inicial, opcoes, tipos }: { chave: string; rotulo: string; inicial: QuartoEditavel[]; opcoes: OpcaoPessoa[]; tipos: TipoQuarto[] }) {
  const [quartos, setQuartos] = useState<QuartoEditavel[]>(inicial);
  const vagasDe = (q: QuartoEditavel): number => {
    const fixo = tipos.find((t) => t.valor === q.tipo)?.vagas;
    if (fixo) return fixo;
    return typeof q.vagas === 'number' ? q.vagas : 0;
  };
  const muda = (i: number, parte: Partial<QuartoEditavel>) => setQuartos((l) => l.map((x, j) => (j === i ? { ...x, ...parte } : x)));
  const mudaHospede = (i: number, k: number, h: HospedeEditavel) => setQuartos((l) => l.map((x, j) => (j === i ? { ...x, hospedes: x.hospedes.map((y, m) => (m === k ? h : y)) } : x)));
  const saida = quartos.map((q) => ({
    tipo: q.tipo,
    ...(q.tipo === 'outro' ? { nomeOutro: q.nomeOutro, vagas: q.vagas } : {}),
    hospedes: q.hospedes,
  }));
  return (
    <fieldset className="grid gap-3">
      <legend className="rotulo">{rotulo}</legend>
      <input type="hidden" name={`${chave}_json`} value={JSON.stringify(saida)} />
      {quartos.map((q, i) => {
        const vagas = vagasDe(q);
        const cheio = q.hospedes.length >= vagas;
        return (
          <div key={i} className="grid gap-2 rounded-xl border border-borda p-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                value={q.tipo}
                onChange={(e) => {
                  const tipo = e.target.value;
                  const fixo = tipos.find((t) => t.valor === tipo)?.vagas;
                  // Ao trocar para um tipo menor, só ficam os hóspedes que cabem.
                  muda(i, { tipo, ...(fixo ? { hospedes: q.hospedes.slice(0, fixo) } : {}) });
                }}
                className="campo"
                aria-label={`Tipo do quarto ${i + 1}`}
              >
                <option value="">Tipo do quarto…</option>
                {tipos.map((t) => (
                  <option key={t.valor} value={t.valor}>
                    {t.texto}
                  </option>
                ))}
              </select>
              {q.tipo === 'outro' && (
                <>
                  <input value={q.nomeOutro} onChange={(e) => muda(i, { nomeOutro: e.target.value })} className="campo" placeholder="Nome do quarto: Suíte" aria-label={`Nome do quarto ${i + 1}`} maxLength={200} />
                  <input
                    type="number"
                    min={1}
                    max={VAGAS_MAXIMAS_OUTRO}
                    step={1}
                    inputMode="numeric"
                    value={q.vagas}
                    onChange={(e) => {
                      const n = e.target.value === '' ? '' : Math.floor(Number(e.target.value));
                      muda(i, { vagas: n, ...(typeof n === 'number' && n >= 1 ? { hospedes: q.hospedes.slice(0, n) } : {}) });
                    }}
                    className="campo"
                    placeholder="Vagas"
                    aria-label={`Vagas do quarto ${i + 1}`}
                  />
                </>
              )}
            </div>
            {q.tipo && (
              <p className="ajuda">
                {q.hospedes.length} de {vagas || '?'} {vagas === 1 ? 'vaga' : 'vagas'}.
              </p>
            )}
            {q.hospedes.map((h, k) => (
              <div key={k} className="grid gap-2 rounded-lg bg-superficie-2 p-2 sm:grid-cols-[1fr_auto]">
                <SeletorDePessoa item={h} opcoes={opcoes} rotulo={`Hóspede ${k + 1} do quarto ${i + 1}`} aoMudar={(n) => mudaHospede(i, k, n)} />
                <button type="button" onClick={() => muda(i, { hospedes: q.hospedes.filter((_, m) => m !== k) })} className="botao-secundario min-h-10 sm:w-auto">
                  Tirar
                </button>
              </div>
            ))}
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" disabled={!q.tipo || cheio} onClick={() => muda(i, { hospedes: [...q.hospedes, { nome: '' }] })} className="botao-secundario min-h-10 disabled:opacity-50">
                Adicionar hóspede
              </button>
              <button type="button" onClick={() => setQuartos((l) => l.filter((_, j) => j !== i))} className="botao-secundario min-h-10">
                Remover quarto
              </button>
            </div>
            {q.tipo && cheio && <p className="ajuda">Quarto cheio.</p>}
          </div>
        );
      })}
      <button type="button" onClick={() => setQuartos((l) => [...l, { tipo: '', nomeOutro: '', vagas: '', hospedes: [] }])} className="botao-secundario min-h-10">
        Adicionar quarto
      </button>
      <p className="ajuda">Escolha o tipo e depois quem fica, até o limite de vagas. No tipo “Outro”, informe o nome e as vagas.</p>
    </fieldset>
  );
}
