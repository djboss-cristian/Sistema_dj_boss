'use client';
import { useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { deveMostrarCriar, filtrarItens, moverIndice, type Item } from './lista-com-criacao-logica';

type RespostaCriar = { id?: string; erro?: string };

type Entrada =
  | { tipo: 'vazio' }
  | { tipo: 'item'; item: Item }
  | { tipo: 'criar'; texto: string }
  | { tipo: 'gerenciar'; href: string };

/**
 * Caixa de escolha com "+": digite para filtrar e, se o nome não existir, crie na hora.
 * Combobox acessível (WAI-ARIA): setas movem, Enter escolhe ou cria, Esc fecha.
 * Leva o id escolhido num campo escondido chamado `nome`, para funcionar dentro de formulários.
 */
export function ListaComCriacao({
  itens,
  valor = '',
  nome,
  rotulo,
  criar,
  gerenciarHref,
  vazioTexto,
  obrigatorio = false,
  onChange,
  ajuda,
}: {
  itens: Item[];
  valor?: string;
  nome: string;
  rotulo: string;
  /** Cria o item no servidor. Devolve `{ id }` ou `{ erro }` (mensagem em pt-BR). Sem ele, só escolhe. */
  criar?: (nome: string) => Promise<RespostaCriar>;
  /** Link "Gerenciar…" no fim da lista, para a tela que renomeia, reordena e arquiva. */
  gerenciarHref?: string;
  /** Texto da opção que limpa a escolha (ex.: "Sem função"). Sem ele, não há opção vazia. */
  vazioTexto?: string;
  obrigatorio?: boolean;
  onChange?: (id: string) => void;
  ajuda?: string;
}) {
  const uid = useId();
  const router = useRouter();
  const raiz = useRef<HTMLDivElement>(null);
  const [criados, setCriados] = useState<Item[]>([]);
  const [selecionado, setSelecionado] = useState(valor);
  const todos = useMemo(() => [...itens, ...criados.filter((c) => !itens.some((i) => i.id === c.id))], [itens, criados]);
  const nomeSelecionado = todos.find((i) => i.id === selecionado)?.nome ?? '';

  const [texto, setTexto] = useState(nomeSelecionado);
  // Valor controlado de fora (ex.: o formulário limpa depois de salvar): acompanha a mudança.
  const [valorAnterior, setValorAnterior] = useState(valor);
  if (valor !== valorAnterior) {
    setValorAnterior(valor);
    if (valor !== selecionado) {
      setSelecionado(valor);
      setTexto(todos.find((i) => i.id === valor)?.nome ?? '');
    }
  }
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(-1);
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState('');

  // Mostrar tudo ao abrir sem digitar nada novo (texto igual ao item escolhido).
  const digitando = texto.trim() !== '' && texto !== nomeSelecionado;
  const termo = digitando ? texto : '';
  const filtrados = filtrarItens(todos, termo);
  const entradas: Entrada[] = [
    ...(vazioTexto && !termo ? [{ tipo: 'vazio' } as Entrada] : []),
    ...filtrados.map((item) => ({ tipo: 'item', item }) as Entrada),
    ...(criar && digitando && deveMostrarCriar(todos, texto) ? [{ tipo: 'criar', texto: texto.trim() } as Entrada] : []),
    ...(gerenciarHref ? [{ tipo: 'gerenciar', href: gerenciarHref } as Entrada] : []),
  ];
  const idOpcao = (n: number) => `${uid}-opcao-${n}`;
  const idLista = `${uid}-lista`;
  const idErro = `${uid}-erro`;

  function escolher(id: string, nomeItem: string) {
    setSelecionado(id);
    setTexto(nomeItem);
    setAberto(false);
    setAtivo(-1);
    setErro('');
    onChange?.(id);
  }

  function fechar() {
    setAberto(false);
    setAtivo(-1);
    setTexto(nomeSelecionado);
  }

  async function criarNovo(t: string) {
    if (criando || !criar) return;
    setCriando(true);
    setErro('');
    try {
      const r = await criar(t);
      if (r.erro || !r.id) {
        setErro(r.erro ?? 'Não foi possível criar. Tente de novo.');
        return;
      }
      setCriados((c) => [...c, { id: r.id!, nome: t }]);
      escolher(r.id, t);
    } catch {
      setErro('Não foi possível criar. Confira a conexão e tente de novo.');
    } finally {
      setCriando(false);
    }
  }

  function ativar(e: Entrada) {
    if (e.tipo === 'vazio') escolher('', '');
    else if (e.tipo === 'item') escolher(e.item.id, e.item.nome);
    else if (e.tipo === 'criar') void criarNovo(e.texto);
    else router.push(e.href);
  }

  function aoTeclar(ev: React.KeyboardEvent<HTMLInputElement>) {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (!aberto) {
        setAberto(true);
        return;
      }
      setAtivo((a) => moverIndice(a, ev.key === 'ArrowDown' ? 1 : -1, entradas.length));
    } else if (ev.key === 'Enter') {
      if (!aberto) return; // fechado: deixa o Enter enviar o formulário
      ev.preventDefault();
      // Sem destaque: um único item filtrado, ou o "Criar", é a escolha óbvia.
      const n = ativo >= 0 ? ativo : digitando ? entradas.findIndex((e) => e.tipo === 'item' || e.tipo === 'criar') : -1;
      const entrada = entradas[n];
      if (entrada) ativar(entrada);
    } else if (ev.key === 'Escape') {
      if (aberto) {
        ev.preventDefault();
        ev.stopPropagation();
        fechar();
      }
    }
  }

  function aoSairDoFoco(ev: React.FocusEvent<HTMLDivElement>) {
    if (!raiz.current?.contains(ev.relatedTarget as Node | null)) fechar();
  }

  return (
    <div ref={raiz} className="relative" onBlur={aoSairDoFoco}>
      <label htmlFor={`${uid}-entrada`} className="rotulo">
        {rotulo}
      </label>
      <input type="hidden" name={nome} value={selecionado} />
      <input
        id={`${uid}-entrada`}
        role="combobox"
        aria-expanded={aberto}
        aria-controls={idLista}
        aria-autocomplete="list"
        aria-activedescendant={aberto && ativo >= 0 ? idOpcao(ativo) : undefined}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? idErro : undefined}
        required={obrigatorio && !selecionado}
        autoComplete="off"
        className="campo"
        placeholder={criar ? 'Digite para buscar ou criar' : 'Digite para buscar'}
        value={texto}
        aria-busy={criando}
        onChange={(e) => {
          setTexto(e.target.value);
          setAberto(true);
          setAtivo(-1);
          setErro('');
        }}
        onFocus={(e) => {
          setAberto(true);
          if (e.target.value === nomeSelecionado) e.target.select();
        }}
        onClick={() => setAberto(true)}
        onKeyDown={aoTeclar}
      />
      {aberto && (
        <ul
          id={idLista}
          role="listbox"
          aria-label={rotulo}
          className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-2xl border border-borda bg-superficie p-1 shadow-[var(--sombra-media)] animar-entrada"
        >
          {entradas.length === 0 && <li className="px-3 py-3 text-sm text-texto-suave">Nada encontrado.</li>}
          {entradas.map((e, n) => {
            const marcado =
              (e.tipo === 'vazio' && !selecionado) || (e.tipo === 'item' && e.item.id === selecionado);
            return (
              <li
                key={idOpcao(n)}
                id={idOpcao(n)}
                role="option"
                aria-selected={marcado}
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={() => ativar(e)}
                onMouseEnter={() => setAtivo(n)}
                className={`flex min-h-11 cursor-pointer items-center rounded-xl px-3 text-base transition-colors ${
                  n === ativo ? 'bg-acento-suave text-texto' : 'text-texto'
                } ${e.tipo === 'criar' ? 'font-semibold text-acento' : ''} ${e.tipo === 'gerenciar' ? 'mt-1 border-t border-borda text-texto-suave underline underline-offset-2' : ''} ${
                  marcado ? 'font-semibold' : ''
                }`}
              >
                {marcado && e.tipo === 'item' && <span aria-hidden className="mr-2 text-acento">✓</span>}
                {e.tipo === 'vazio' && vazioTexto}
                {e.tipo === 'item' && e.item.nome}
                {e.tipo === 'criar' && `+ Criar "${e.texto}"`}
                {e.tipo === 'gerenciar' && 'Gerenciar…'}
              </li>
            );
          })}
        </ul>
      )}
      {ajuda && !erro && <span className="ajuda mt-1 block">{ajuda}</span>}
      <p id={idErro} aria-live="polite" className="mt-1 min-h-5 text-sm">
        {criando && <span className="text-texto-suave">Criando…</span>}
        {erro && <span className="font-semibold text-vermelho">{erro}</span>}
      </p>
    </div>
  );
}
