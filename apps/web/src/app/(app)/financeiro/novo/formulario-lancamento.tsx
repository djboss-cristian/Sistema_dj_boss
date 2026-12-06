'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { ListaComCriacao } from '@/components/lista-com-criacao';
import { criarCategoriaRapida, salvarLancamento, sugerirCategoriaAcao } from '../acoes';
import { ehFalhaDeRede, guardarNaFila } from './fila';
import { podeGuardarOffline, type Modo, type PayloadLancamento, type Repeticao } from './tipos';

type Opcao = { valor: string; texto: string };
export interface DadosFormulario {
  usuarioId: string;
  hoje: string;
  repeticaoInicial: Repeticao;
  modoInicial: Modo;
  /** Abre a despesa já como compra no cartão. */
  cartaoInicial?: boolean;
  caixas: { id: string; nome: string }[];
  /** Transferência pode ir para um caixa do outro lado (ex.: pró-labore do PJ para o PF). */
  caixasDestino?: { id: string; nome: string }[];
  contas: { id: string; apelido: string; caixaId: string }[];
  cartoes: { id: string; apelido: string; caixaId: string; diaFechamento: number }[];
  categorias: { id: string; nome: string; tipo: 'receita' | 'despesa'; subcategorias: { id: string; nome: string }[] }[];
  formas: Opcao[];
  /** Shows que podem receber o lançamento (custo ou receita do show). */
  shows: { id: string; rotulo: string }[];
  eventoInicial?: string;
}

const REPETICOES: { valor: Repeticao; texto: string; ajuda: string }[] = [
  { valor: 'unica', texto: 'Só desta vez', ajuda: 'Uma despesa avulsa.' },
  { valor: 'por_evento', texto: 'Por evento', ajuda: 'Custo de um show (combustível, pedágio...).' },
  { valor: 'fixa_mensal', texto: 'Todo mês', ajuda: 'Repete todo mês, sem data para acabar.' },
  { valor: 'fixa_prazo', texto: 'Todo mês, até um mês', ajuda: 'Repete até o mês de término.' },
  { valor: 'parcelada', texto: 'Parcelada (boleto, financiamento)', ajuda: 'O valor informado é o total, dividido nas parcelas.' },
  { valor: 'balao_anual', texto: 'Uma vez por ano (balão)', ajuda: 'Vence todo ano no mesmo dia e mês.' },
];

const novaChave = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

type Linha = PayloadLancamento['divisao'][number];

export function FormularioLancamento(d: DadosFormulario) {
  const [modo, setModo] = useState<Modo>(d.modoInicial);
  const [repeticao, setRepeticao] = useState<Repeticao>(d.repeticaoInicial);
  const [caixaId, setCaixaId] = useState(d.caixas[0]?.id ?? '');
  const [categoriaId, setCategoriaId] = useState('');
  const [subcategoriaId, setSubcategoriaId] = useState('');
  /** De onde veio a categoria preenchida sozinha (some quando a pessoa escolhe outra). */
  const [sugerida, setSugerida] = useState<'historico' | 'palavra' | null>(null);
  /** A pessoa já escolheu a categoria: a sugestão não mexe mais. */
  const escolheuCategoria = useRef(false);
  const pedidoSugestao = useRef(0);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Categorias criadas pelo campo "+" nesta tela, para valerem na troca de Despesa/Receita. */
  const [criadas, setCriadas] = useState<{ id: string; nome: string; tipo: 'receita' | 'despesa' }[]>([]);
  const [forma, setForma] = useState(d.cartaoInicial && d.modoInicial === 'despesa' ? 'cartao_credito' : d.repeticaoInicial === 'unica' ? 'pix' : 'boleto');
  const [jaPago, setJaPago] = useState(false);
  const [divisao, setDivisao] = useState<Linha[]>([]);
  const [chave, setChave] = useState(novaChave);
  const [resultado, setResultado] = useState<{ erro?: string; ok?: string; id?: string; offline?: boolean }>({});
  const [enviando, iniciar] = useTransition();
  const ref = useRef<HTMLFormElement>(null);

  const cartao = modo === 'despesa' && forma === 'cartao_credito';
  const recorrente = modo === 'despesa' && !cartao && repeticao !== 'unica' && repeticao !== 'por_evento';
  const categorias = d.categorias.filter((c) => c.tipo === (modo === 'receita' ? 'receita' : 'despesa'));
  const subcategorias = categorias.find((c) => c.id === categoriaId)?.subcategorias ?? [];
  const contas = d.contas.filter((c) => c.caixaId === caixaId);
  const cartoes = d.cartoes.filter((c) => c.caixaId === caixaId);
  const formas = useMemo(
    () => (modo === 'despesa' && !recorrente ? d.formas : d.formas.filter((f) => f.valor !== 'cartao_credito')),
    [modo, recorrente, d.formas],
  );

  useEffect(() => () => {
    if (espera.current) clearTimeout(espera.current);
  }, []);

  function zerarCategoria() {
    pedidoSugestao.current++;
    escolheuCategoria.current = false;
    setCategoriaId('');
    setSubcategoriaId('');
    setSugerida(null);
  }

  /** Espera a pessoa parar de digitar e pede a categoria ao servidor. */
  function aoDigitarDescricao(texto: string) {
    if (espera.current) clearTimeout(espera.current);
    const pedido = ++pedidoSugestao.current;
    if (modo === 'transferencia' || escolheuCategoria.current || texto.trim().length < 3) return;
    espera.current = setTimeout(async () => {
      const r = await sugerirCategoriaAcao(texto, modo);
      if (!r || pedido !== pedidoSugestao.current || escolheuCategoria.current) return;
      const tipo = modo === 'receita' ? 'receita' : 'despesa';
      const cat = d.categorias.find((c) => c.id === r.categoriaId && c.tipo === tipo);
      if (!cat) return;
      setCategoriaId(cat.id);
      setSubcategoriaId(cat.subcategorias.some((s) => s.id === r.subcategoriaId) ? (r.subcategoriaId ?? '') : '');
      setSugerida(r.motivo);
    }, 400);
  }

  function trocarModo(m: Modo) {
    setModo(m);
    zerarCategoria();
    setResultado({});
    if (m !== 'despesa' && forma === 'cartao_credito') setForma('pix');
  }

  function montar(f: FormData): PayloadLancamento {
    const t = (k: string) => String(f.get(k) ?? '').trim();
    return {
      chaveOffline: chave,
      modo,
      descricao: t('descricao'),
      valor: t('valor'),
      categoriaId: modo === 'transferencia' ? '' : categoriaId,
      subcategoriaId,
      caixaId,
      contaId: t('contaId'),
      caixaDestinoId: t('caixaDestinoId'),
      formaPagamento: forma,
      cartaoId: t('cartaoId'),
      parcelas: t('parcelas') || '1',
      data: t('data'),
      jaPago: !recorrente && !cartao && jaPago,
      dataPagamento: t('dataPagamento'),
      repeticao: modo === 'despesa' && !cartao ? repeticao : 'unica',
      termino: t('termino'),
      numeroParcelas: t('numeroParcelas'),
      mesBalao: '',
      observacoes: t('observacoes'),
      etiquetas: t('etiquetas'),
      eventoId: modo !== 'transferencia' && !recorrente ? t('eventoId') : '',
      divisao: modo === 'despesa' && !recorrente ? divisao : [],
    };
  }

  function limpar() {
    ref.current?.reset();
    zerarCategoria();
    setJaPago(false);
    setDivisao([]);
    setChave(novaChave());
  }

  function aoEnviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload = montar(new FormData(e.currentTarget));
    const guardar = () => {
      guardarNaFila(d.usuarioId, payload);
      limpar();
      setResultado({ ok: 'Sem internet: o lançamento ficou guardado neste aparelho e será enviado quando a conexão voltar.', offline: true });
    };
    if (!navigator.onLine && podeGuardarOffline(payload)) return guardar();
    if (!navigator.onLine) {
      setResultado({ erro: 'Despesa que se repete precisa de internet para ser criada. Tente quando a conexão voltar.' });
      return;
    }
    iniciar(async () => {
      try {
        const r = await salvarLancamento(payload);
        if (r.erro) return setResultado({ erro: r.erro });
        limpar();
        setResultado({ ok: r.ok, id: r.id });
      } catch (erro) {
        if (ehFalhaDeRede(erro) && podeGuardarOffline(payload)) return guardar();
        setResultado({ erro: 'Não foi possível salvar. Confira a conexão e tente de novo.' });
      }
    });
  }

  const rotuloData = modo === 'transferencia' ? 'Data' : cartao ? 'Data da compra' : recorrente ? 'Primeiro vencimento' : 'Vencimento';

  return (
    <form ref={ref} onSubmit={aoEnviar} className="grid gap-5" noValidate={false}>
      <fieldset>
        <legend className="rotulo">Lançar rápido</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {(
            [
              ['receita', 'Receita', modo === 'receita', () => trocarModo('receita')],
              ['despesa', 'Despesa', modo === 'despesa' && !cartao, () => {
                trocarModo('despesa');
                setForma('pix');
              }],
              ['cartao', 'Compra no cartão', cartao, () => {
                if (modo !== 'despesa') trocarModo('despesa');
                setRepeticao('unica');
                setForma('cartao_credito');
              }],
              ['transferencia', 'Transferência', modo === 'transferencia', () => trocarModo('transferencia')],
            ] as [string, string, boolean, () => void][]
          ).map(([chave, texto, ativo, aoClicar]) => (
            <button
              key={chave}
              type="button"
              aria-pressed={ativo}
              onClick={aoClicar}
              className={`botao-secundario min-h-14 px-2 text-base font-semibold ${ativo ? 'border-couro bg-couro text-sobre-couro' : ''}`}
            >
              {texto}
            </button>
          ))}
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="botao-secundario col-span-2 min-h-14 flex-col gap-0 px-2 text-base opacity-60 sm:col-span-1"
          >
            <span className="font-semibold">Foto do comprovante</span>
            <span className="text-xs font-normal">chega no próximo bloco</span>
          </button>
        </div>
      </fieldset>

      {modo !== 'transferencia' && (
        <label className="block">
          <span className="rotulo">Descrição</span>
          <input
            name="descricao"
            required
            className="campo"
            placeholder={modo === 'receita' ? 'Ex.: Cachê show Fazenda Boa Vista' : 'Ex.: Combustível ida ao show'}
            onChange={(e) => aoDigitarDescricao(e.target.value)}
          />
        </label>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="rotulo">{recorrente && (repeticao === 'parcelada' || repeticao === 'balao_anual') ? 'Valor total (R$)' : 'Valor (R$)'}</span>
          <input
            name="valor"
            inputMode="decimal"
            className="campo text-lg font-semibold"
            placeholder="0,00"
            required={modo !== 'despesa' || cartao || repeticao === 'parcelada'}
            autoComplete="off"
          />
          {modo === 'despesa' && !cartao && repeticao !== 'parcelada' && (
            <span className="ajuda mt-1 block">Ainda não sabe? Deixe vazio: fica como pendente de valor.</span>
          )}
        </label>
        <label className="block">
          <span className="rotulo">{rotuloData}</span>
          <input name="data" type="date" defaultValue={d.hoje} required className="campo" />
          {recorrente && <span className="ajuda mt-1 block">O dia desta data vale para os outros meses.</span>}
        </label>
      </div>

      {modo !== 'transferencia' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <ListaComCriacao
            rotulo="Categoria"
            nome="categoriaId"
            itens={[...categorias, ...criadas.filter((c) => c.tipo === (modo === 'receita' ? 'receita' : 'despesa'))].map((c) => ({ id: c.id, nome: c.nome }))}
            valor={categoriaId}
            obrigatorio
            ajuda={sugerida ? (sugerida === 'historico' ? 'Sugerido pelo histórico' : 'Sugerido pela descrição') : undefined}
            onChange={(id) => {
              escolheuCategoria.current = true;
              pedidoSugestao.current++;
              setSugerida(null);
              setSubcategoriaId('');
              setCategoriaId(id);
            }}
            criar={async (nome) => {
              const tipo = modo === 'receita' ? 'receita' : 'despesa';
              const r = await criarCategoriaRapida(nome, tipo);
              if (r.id) setCriadas((c) => [...c, { id: r.id!, nome, tipo }]);
              return r;
            }}
            gerenciarHref="/financeiro/categorias"
          />
          {subcategorias.length > 0 && (
            <label className="block">
              <span className="rotulo">Subcategoria</span>
              <select name="subcategoriaId" value={subcategoriaId} onChange={(e) => setSubcategoriaId(e.target.value)} className="campo">
                <option value="">Nenhuma</option>
                {subcategorias.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {modo !== 'transferencia' && !recorrente && d.shows.length > 0 && (
        <label className="block">
          <span className="rotulo">Show</span>
          <select name="eventoId" defaultValue={d.eventoInicial ?? ''} className="campo">
            <option value="">Nenhum</option>
            {d.shows.map((s) => (
              <option key={s.id} value={s.id}>
                {s.rotulo}
              </option>
            ))}
          </select>
          <span className="ajuda mt-1 block">Ligue o custo ao show para ele entrar na margem do show.</span>
        </label>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="rotulo">{modo === 'transferencia' ? 'Sai do caixa' : 'Caixa'}</span>
          <select name="caixaId" value={caixaId} onChange={(e) => setCaixaId(e.target.value)} className="campo">
            {d.caixas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
        {modo === 'transferencia' ? (
          <label className="block">
            <span className="rotulo">Entra no caixa</span>
            <select
              name="caixaDestinoId"
              defaultValue={(d.caixasDestino ?? d.caixas).find((c) => c.id !== caixaId)?.id}
              className="campo"
              key={caixaId}
            >
              {(d.caixasDestino ?? d.caixas)
                .filter((c) => c.id !== caixaId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
            </select>
          </label>
        ) : (
          <label className="block">
            <span className="rotulo">Forma de pagamento</span>
            <select name="formaPagamento" value={forma} onChange={(e) => setForma(e.target.value)} className="campo">
              {formas
                .filter((f) => modo === 'despesa' || f.valor !== 'cartao_credito')
                .map((f) => (
                  <option key={f.valor} value={f.valor}>
                    {f.texto}
                  </option>
                ))}
            </select>
          </label>
        )}
      </div>

      {cartao ? (
        <div className="grid gap-4 rounded-xl border border-borda bg-superficie-2 p-4 sm:grid-cols-2">
          {cartoes.length ? (
            <>
              <label className="block">
                <span className="rotulo">Cartão</span>
                <select name="cartaoId" required className="campo" key={caixaId}>
                  {cartoes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.apelido} (fecha dia {c.diaFechamento})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="rotulo">Parcelas</span>
                <input name="parcelas" type="number" min={1} max={48} defaultValue={1} className="campo" />
              </label>
              <p className="ajuda sm:col-span-2">
                A compra conta como despesa agora. O dinheiro só sai do caixa quando você pagar a fatura. Compra no dia do fechamento ou depois vai
                para a fatura seguinte.
              </p>
            </>
          ) : (
            <p className="sm:col-span-2">
              Este caixa não tem cartão cadastrado.{' '}
              <Link href="/financeiro/cadastros" className="font-semibold underline">
                Cadastrar cartão
              </Link>
            </p>
          )}
        </div>
      ) : (
        contas.length > 0 && (
          <label className="block">
            <span className="rotulo">{modo === 'transferencia' ? 'Conta de saída' : 'Conta'} (opcional)</span>
            <select name="contaId" defaultValue="" className="campo" key={caixaId}>
              <option value="">Não informar</option>
              {contas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.apelido}
                </option>
              ))}
            </select>
          </label>
        )
      )}

      {modo === 'transferencia' && (
        <>
          <label className="block">
            <span className="rotulo">Forma</span>
            <select name="formaPagamento" value={forma === 'cartao_credito' ? 'pix' : forma} onChange={(e) => setForma(e.target.value)} className="campo">
              {formas
                .filter((f) => f.valor !== 'cartao_credito')
                .map((f) => (
                  <option key={f.valor} value={f.valor}>
                    {f.texto}
                  </option>
                ))}
            </select>
          </label>
          <label className="block">
            <span className="rotulo">Descrição (opcional)</span>
            <input name="descricao" className="campo" placeholder="Ex.: Reserva do mês" />
          </label>
          <p className="ajuda">Transferência não é receita nem despesa: só move o dinheiro de um caixa para outro.</p>
        </>
      )}

      {modo === 'despesa' && !cartao && (
        <fieldset className="grid gap-3">
          <legend className="rotulo">Repete?</legend>
          <select value={repeticao} onChange={(e) => setRepeticao(e.target.value as Repeticao)} className="campo" aria-describedby="ajuda-repeticao">
            {REPETICOES.map((r) => (
              <option key={r.valor} value={r.valor}>
                {r.texto}
              </option>
            ))}
          </select>
          <span id="ajuda-repeticao" className="ajuda">
            {REPETICOES.find((r) => r.valor === repeticao)?.ajuda}
            {recorrente && ' Os próximos 12 meses são lançados de uma vez. Precisa de internet.'}
          </span>
          {repeticao === 'fixa_prazo' && (
            <label className="block">
              <span className="rotulo">Último mês</span>
              <input name="termino" type="month" required className="campo" />
            </label>
          )}
          {repeticao === 'parcelada' && (
            <label className="block">
              <span className="rotulo">Número de parcelas</span>
              <input name="numeroParcelas" type="number" min={2} max={120} required className="campo" />
            </label>
          )}
        </fieldset>
      )}

      {modo !== 'transferencia' && !cartao && !recorrente && (
        <div className="grid gap-3">
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" checked={jaPago} onChange={(e) => setJaPago(e.target.checked)} className="size-5 accent-couro" />
            <span className="font-semibold">{modo === 'receita' ? 'Já recebi' : 'Já paguei'}</span>
          </label>
          {jaPago && (
            <label className="block sm:w-1/2">
              <span className="rotulo">{modo === 'receita' ? 'Recebido em' : 'Pago em'}</span>
              <input name="dataPagamento" type="date" defaultValue={d.hoje} className="campo" />
            </label>
          )}
        </div>
      )}

      {modo !== 'transferencia' && (
        <details className="rounded-xl border border-borda p-4">
          <summary className="cursor-pointer font-semibold">Mais detalhes (observações, etiquetas{modo === 'despesa' && !recorrente ? ', divisão' : ''})</summary>
          <div className="mt-4 grid gap-4">
            <label className="block">
              <span className="rotulo">Observações</span>
              <textarea name="observacoes" rows={2} className="campo py-2" />
            </label>
            {!recorrente && (
              <label className="block">
                <span className="rotulo">Etiquetas</span>
                <input name="etiquetas" className="campo" placeholder="Ex.: turnê sul, equipamento" />
                <span className="ajuda mt-1 block">Separe por vírgula.</span>
              </label>
            )}
            {modo === 'despesa' && !recorrente && (
              <div className="grid gap-2">
                <p className="rotulo">Divisão com integrantes</p>
                {divisao.map((linha, i) => (
                  <div key={i} className="grid grid-cols-[1fr_6rem_6rem_auto] items-end gap-2">
                    <input
                      aria-label="Nome"
                      placeholder="Nome"
                      value={linha.integrante}
                      onChange={(e) => setDivisao(divisao.map((x, j) => (j === i ? { ...x, integrante: e.target.value } : x)))}
                      className="campo"
                    />
                    <select
                      aria-label="Como divide"
                      value={linha.tipo}
                      onChange={(e) => setDivisao(divisao.map((x, j) => (j === i ? { ...x, tipo: e.target.value as Linha['tipo'] } : x)))}
                      className="campo px-2"
                    >
                      <option value="percentual">%</option>
                      <option value="valor">R$</option>
                    </select>
                    <input
                      aria-label={linha.tipo === 'percentual' ? 'Percentual' : 'Valor'}
                      inputMode="decimal"
                      value={linha.quantidade}
                      onChange={(e) => setDivisao(divisao.map((x, j) => (j === i ? { ...x, quantidade: e.target.value } : x)))}
                      className="campo"
                    />
                    <button type="button" onClick={() => setDivisao(divisao.filter((_, j) => j !== i))} className="min-h-12 px-2 text-vermelho" aria-label="Tirar esta linha">
                      ✕
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setDivisao([...divisao, { integrante: '', tipo: 'percentual', quantidade: '' }])}
                  className="botao-secundario justify-self-start"
                >
                  Adicionar pessoa
                </button>
              </div>
            )}
          </div>
        </details>
      )}

      <div className="grid gap-2">
        <button type="submit" disabled={enviando} className="botao-principal w-full sm:w-auto sm:justify-self-start">
          {enviando ? 'Salvando…' : 'Salvar lançamento'}
        </button>
        <p aria-live="polite" className="min-h-5">
          {resultado.erro && <span className="font-semibold text-vermelho">{resultado.erro}</span>}
          {resultado.ok && (
            <span className={`font-semibold ${resultado.offline ? 'text-amarelo' : 'text-pasto'}`}>
              {resultado.ok}{' '}
              {resultado.id && (
                <Link href={`/financeiro/lancamentos/${resultado.id}`} className="underline">
                  Abrir lançamento
                </Link>
              )}
            </span>
          )}
        </p>
      </div>
    </form>
  );
}
