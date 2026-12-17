'use client';
import { useActionState, useMemo, useRef, useState } from 'react';
import { DialogoConfirmacao } from '@/components/dialogo-confirmacao';
import type { Resultado } from '@/lib/acao';
import { confirmarCupomAcao, descartarCupomAcao, type DadosConfirmacao } from '../acoes';

export interface CandidatoTela {
  chave: string;
  lancamentoIds: string[];
  descricao: string;
  valorCentavos: number;
  data: string;
  exato: boolean;
  /** Caixa do lançamento que já existe: ao juntar, o cupom fica nele. */
  caixaId: string;
}

interface Opcao {
  id: string;
  nome: string;
}
interface Grupo {
  categoriaId: string;
  valor: string;
  dica: string;
}

/** "1.234,56" → 123456. Vazio ou inválido → null. */
function centavos(v: string): number | null {
  const limpo = v.trim().replace(/[R$\s.]/g, '').replace(',', '.');
  if (!limpo || !/^\d+(\.\d{1,2})?$/.test(limpo)) return null;
  return Math.round(Number(limpo) * 100);
}
const reais = (c: number) => `R$ ${(c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Formas que saem de uma conta (as outras: cartão de crédito usa o cartão; dinheiro não tem conta). */
const usaConta = (forma: string) => forma !== 'cartao_credito' && forma !== 'dinheiro';

export function FormularioCupom({
  cupomId,
  aviso,
  inicial,
  caixas,
  contas,
  cartoes,
  categorias,
  formas,
  shows,
  centros,
  pessoas,
  candidatos,
  naoJuntar,
}: {
  cupomId: string;
  aviso: string | null;
  inicial: {
    data: string;
    descricao: string;
    caixaId: string;
    formaPagamento: string;
    contaId: string;
    cartaoId: string;
    destino: string;
    grupos: Grupo[];
    totalLidoCentavos: number | null;
  };
  caixas: (Opcao & { escopo: string })[];
  contas: (Opcao & { caixaId: string })[];
  cartoes: (Opcao & { caixaId: string })[];
  categorias: (Opcao & { escopo: string })[];
  formas: { valor: string; texto: string }[];
  shows: Opcao[];
  centros: Opcao[];
  /** Pessoas para "Pago por" (reembolso). */
  pessoas: Opcao[];
  candidatos: CandidatoTela[];
  naoJuntar: boolean;
}) {
  const [estado, confirmar, confirmando] = useActionState<Resultado, FormData>(confirmarCupomAcao, {});
  const [estadoDescarte, descartar, descartando] = useActionState<Resultado, FormData>(descartarCupomAcao, {});
  // Descarte pede confirmação no diálogo do app (não no confirm() do navegador).
  const [confirmarDescarte, setConfirmarDescarte] = useState(false);
  const formDescarte = useRef<HTMLFormElement>(null);
  const [data, setData] = useState(inicial.data);
  const [descricao, setDescricao] = useState(inicial.descricao);
  const [caixaId, setCaixaId] = useState(inicial.caixaId);
  const [forma, setForma] = useState(inicial.formaPagamento);
  const [contaId, setContaId] = useState(inicial.contaId);
  const [cartaoId, setCartaoId] = useState(inicial.cartaoId);
  const [destino, setDestino] = useState(inicial.destino);
  const [pagoPor, setPagoPor] = useState('');
  const [grupos, setGrupos] = useState<Grupo[]>(inicial.grupos);
  // null = ainda não escolheu; '' = "Lançar separado"; senão a chave do candidato.
  const [juntar, setJuntar] = useState<string | null>(candidatos.length ? null : '');

  const escopo = caixas.find((c) => c.id === caixaId)?.escopo;
  const categoriasDoCaixa = categorias.filter((c) => c.escopo === escopo);
  const contasDoCaixa = contas.filter((c) => c.caixaId === caixaId);
  const cartoesDoCaixa = cartoes.filter((c) => c.caixaId === caixaId);
  const escolhido = candidatos.find((c) => c.chave === juntar) ?? null;
  const alvo = escolhido ? escolhido.valorCentavos : inicial.totalLidoCentavos;
  // "Pago por" não vale no cartão de crédito nem ao juntar com um lançamento que já existe.
  const podePagoPor = pessoas.length > 0 && forma !== 'cartao_credito' && !escolhido;
  const soma = grupos.reduce((t, g) => t + (centavos(g.valor) ?? 0), 0);

  const dados: DadosConfirmacao = useMemo(
    () => ({
      data,
      descricao,
      caixaId,
      formaPagamento: forma,
      contaId: usaConta(forma) ? contaId : '',
      cartaoId: forma === 'cartao_credito' ? cartaoId : '',
      destino,
      grupos: grupos.map((g) => ({ categoriaId: g.categoriaId, valor: g.valor })),
      juntarCom: escolhido ? escolhido.lancamentoIds : [],
      pagoPorPessoaId: podePagoPor ? pagoPor : '',
    }),
    [data, descricao, caixaId, forma, contaId, cartaoId, destino, grupos, escolhido, podePagoPor, pagoPor],
  );

  const mudarGrupo = (i: number, m: Partial<Grupo>) => setGrupos((gs) => gs.map((g, j) => (j === i ? { ...g, ...m } : g)));

  /** Troca o caixa; conta, cartão e categorias do caixa anterior deixam de valer. */
  function trocarCaixa(novo: string) {
    if (novo === caixaId) return;
    const mudaEscopo = caixas.find((c) => c.id === novo)?.escopo !== escopo;
    setCaixaId(novo);
    setContaId('');
    setCartaoId('');
    if (mudaEscopo) setGrupos((gs) => gs.map((g) => ({ ...g, categoriaId: '' })));
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_1fr]">
      <figure className="painel self-start p-2 lg:sticky lg:top-20">
        <a href={`/financeiro/cupons/${cupomId}/foto`} target="_blank" rel="noopener" title="Abrir a foto em tamanho real">
          {/* eslint-disable-next-line @next/next/no-img-element -- foto privada: link temporário pela rota */}
          <img src={`/financeiro/cupons/${cupomId}/foto`} alt="Foto do cupom" className="max-h-[70vh] w-full rounded-lg object-contain" />
        </a>
        <figcaption className="ajuda mt-2 text-center">Toque na foto para ampliar.</figcaption>
      </figure>

      <div className="grid gap-4">
        {aviso && <p className="painel border-amarelo/60 font-semibold text-amarelo">{aviso}</p>}

        {candidatos.length > 0 && (
          <section className="painel border-acento/50" aria-labelledby="parecido">
            <h2 id="parecido" className="text-lg font-bold">
              Já existe um lançamento parecido
            </h2>
            <p className="ajuda mt-1">
              Pode ser a mesma compra, vinda da fatura ou do banco. Juntar evita lançar duas vezes: o lançamento que já existe é dividido nas
              categorias abaixo.
            </p>
            <ul className="mt-3 grid gap-2">
              {candidatos.map((c) => (
                <li key={c.chave} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-borda p-3">
                  <span>
                    <span className="font-semibold">{c.descricao}</span>
                    <span className="block text-sm text-texto-suave">
                      {reais(c.valorCentavos)} · {dataBR(c.data)}
                      {!c.exato && ' · valor diferente'}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-pressed={juntar === c.chave}
                    onClick={() => {
                      setJuntar(c.chave);
                      trocarCaixa(c.caixaId);
                      // Um grupo só: já fecha com o valor do lançamento que existe.
                      if (grupos.length === 1) mudarGrupo(0, { valor: (c.valorCentavos / 100).toFixed(2).replace('.', ',') });
                    }}
                    className={juntar === c.chave ? 'botao-principal' : 'botao-secundario'}
                  >
                    Juntar com este
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              aria-pressed={juntar === ''}
              onClick={() => setJuntar('')}
              className={`mt-3 ${juntar === '' ? 'botao-principal' : 'botao-secundario'}`}
            >
              Lançar separado
            </button>
          </section>
        )}
        {naoJuntar && <p className="ajuda">Este cupom teve a junção desfeita: ele é lançado separado.</p>}

        <form
          action={confirmar}
          className="painel grid gap-4"
          onSubmit={(e) => {
            if (juntar === null) {
              e.preventDefault();
              alert('Escolha "Juntar com este" ou "Lançar separado".');
            }
          }}
        >
          <input type="hidden" name="cupomId" value={cupomId} />
          <input type="hidden" name="dados" value={JSON.stringify(dados)} />

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="rotulo">Descrição</span>
              <input className="campo" value={descricao} onChange={(e) => setDescricao(e.target.value)} required maxLength={200} placeholder="Ex.: Posto, mercado, farmácia" />
            </label>
            <label className="block">
              <span className="rotulo">Data da compra</span>
              <input type="date" className="campo" value={data} onChange={(e) => setData(e.target.value)} required />
            </label>
            <label className="block">
              <span className="rotulo">Caixa</span>
              <select
                className="campo"
                value={caixaId}
                onChange={(e) => trocarCaixa(e.target.value)}
                disabled={!!escolhido}
                aria-describedby={escolhido ? 'caixa-travado' : undefined}
                required
              >
                {caixas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
              {escolhido && (
                <span id="caixa-travado" className="ajuda mt-1 block">
                  Mesmo caixa do lançamento que já existe.
                </span>
              )}
            </label>
            <label className="block">
              <span className="rotulo">Forma de pagamento</span>
              <select className="campo" value={forma} onChange={(e) => setForma(e.target.value)} required>
                {formas.map((f) => (
                  <option key={f.valor} value={f.valor}>
                    {f.texto}
                  </option>
                ))}
              </select>
            </label>
            {forma === 'cartao_credito' ? (
              <label className="block">
                <span className="rotulo">Cartão</span>
                <select className="campo" value={cartaoId} onChange={(e) => setCartaoId(e.target.value)} required>
                  <option value="">Escolha o cartão</option>
                  {cartoesDoCaixa.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </label>
            ) : usaConta(forma) && !(podePagoPor && pagoPor) ? (
              <label className="block">
                <span className="rotulo">Conta</span>
                <select className="campo" value={contaId} onChange={(e) => setContaId(e.target.value)}>
                  <option value="">Sem conta</option>
                  {contasDoCaixa.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {pessoas.length > 0 && (
              <label className="block sm:col-span-2">
                <span className="rotulo">Pago por (opcional)</span>
                <select
                  className="campo"
                  value={podePagoPor ? pagoPor : ''}
                  onChange={(e) => setPagoPor(e.target.value)}
                  disabled={!podePagoPor}
                  aria-describedby="ajuda-pago-por"
                >
                  <option value="">Ninguém: saiu do caixa</option>
                  {pessoas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
                <span id="ajuda-pago-por" className="ajuda mt-1 block">
                  {escolhido
                    ? 'Não vale ao juntar com um lançamento que já existe.'
                    : forma === 'cartao_credito'
                      ? 'Não vale para compra no cartão de crédito.'
                      : podePagoPor && pagoPor
                        ? 'A despesa fica a reembolsar, sem conta. O dinheiro só sai do caixa quando você reembolsar.'
                        : 'Se alguém pagou do próprio bolso, escolha a pessoa: a despesa vai para “A reembolsar”.'}
                </span>
              </label>
            )}
            <label className="block sm:col-span-2">
              <span className="rotulo">Show ou centro de custo</span>
              <select className="campo" value={destino} onChange={(e) => setDestino(e.target.value)}>
                <option value="">Nenhum</option>
                {shows.length > 0 && (
                  <optgroup label="Shows">
                    {shows.map((s) => (
                      <option key={s.id} value={`evento:${s.id}`}>
                        {s.nome}
                      </option>
                    ))}
                  </optgroup>
                )}
                {centros.length > 0 && (
                  <optgroup label="Centros de custo">
                    {centros.map((c) => (
                      <option key={c.id} value={`centro:${c.id}`}>
                        {c.nome}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
          </div>

          <fieldset className="grid gap-3">
            <legend className="text-lg font-bold">Categorias</legend>
            <p className="ajuda -mt-2">Itens de categorias diferentes viram um lançamento por categoria. A soma tem que fechar com o total.</p>
            {grupos.map((g, i) => (
              <div key={i} className="grid gap-2 rounded-lg border border-borda p-3 sm:grid-cols-[1fr_9rem_auto] sm:items-end">
                <label className="block">
                  <span className="rotulo">Categoria</span>
                  <select className="campo" value={g.categoriaId} onChange={(e) => mudarGrupo(i, { categoriaId: e.target.value })} required>
                    <option value="">Escolha a categoria</option>
                    {categoriasDoCaixa.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                  </select>
                  {g.dica && <span className="ajuda mt-1 block">{g.dica}</span>}
                </label>
                <label className="block">
                  <span className="rotulo">Valor (R$)</span>
                  <input className="campo" inputMode="decimal" value={g.valor} onChange={(e) => mudarGrupo(i, { valor: e.target.value })} required placeholder="0,00" />
                </label>
                {grupos.length > 1 && (
                  <button type="button" className="min-h-11 text-sm text-vermelho underline" onClick={() => setGrupos((gs) => gs.filter((_, j) => j !== i))}>
                    Remover
                  </button>
                )}
              </div>
            ))}
            <button type="button" className="botao-secundario justify-self-start" onClick={() => setGrupos((gs) => [...gs, { categoriaId: '', valor: '', dica: '' }])}>
              Adicionar categoria
            </button>
            <p className={`font-semibold ${alvo !== null && soma !== alvo ? 'text-amarelo' : ''}`} aria-live="polite">
              Total das categorias: {reais(soma)}
              {alvo !== null && soma !== alvo && ` · ${escolhido ? 'o lançamento que já existe' : 'o cupom'} tem ${reais(alvo)}`}
            </p>
          </fieldset>

          <div className="grid gap-2">
            <button type="submit" disabled={confirmando || descartando} className="botao-principal w-full sm:w-auto sm:justify-self-start">
              {confirmando ? 'Confirmando…' : 'Confirmar'}
            </button>
            <p aria-live="polite" className="min-h-5 text-sm">
              {estado.erro && <span className="font-semibold text-vermelho">{estado.erro}</span>}
            </p>
          </div>
        </form>

        <form ref={formDescarte} action={descartar} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="cupomId" value={cupomId} />
          <button
            type="button"
            onClick={() => setConfirmarDescarte(true)}
            disabled={confirmando || descartando}
            className="text-sm font-semibold text-vermelho underline"
          >
            {descartando ? 'Descartando…' : 'Descartar'}
          </button>
          {estadoDescarte.erro && <span className="text-sm font-semibold text-vermelho">{estadoDescarte.erro}</span>}
        </form>
        <DialogoConfirmacao
          aberto={confirmarDescarte}
          titulo="Descartar este cupom?"
          rotuloConfirmar="Descartar"
          ocupado={descartando}
          erro={estadoDescarte.erro}
          aoCancelar={() => setConfirmarDescarte(false)}
          aoConfirmar={() => {
            setConfirmarDescarte(false);
            formDescarte.current?.requestSubmit();
          }}
        >
          A foto é apagada e nada é lançado. Esta ação não pode ser desfeita.
        </DialogoConfirmacao>
      </div>
    </div>
  );
}
