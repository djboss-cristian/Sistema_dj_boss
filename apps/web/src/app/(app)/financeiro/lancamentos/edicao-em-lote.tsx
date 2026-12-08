'use client';
import Link from 'next/link';
import { startTransition, useActionState, useState } from 'react';
import { editarSelecionadosAcao, type ResultadoLote } from '../acoes';

type Categoria = { id: string; nome: string; tipo: 'receita' | 'despesa'; subcategorias: { id: string; nome: string }[] };
type Opcao = { id: string; nome: string };

const CAMPOS = [
  { valor: 'categoria', texto: 'Categoria' },
  { valor: 'centroCusto', texto: 'Centro de custo' },
  { valor: 'status', texto: 'Situação' },
] as const;

/**
 * Envolve a lista de lançamentos: as caixas de seleção (name="ids") ficam nas linhas e a barra
 * "Editar selecionados" aparece quando há algum marcado.
 */
export function EdicaoEmLote({
  children,
  categorias,
  centros,
  hoje,
}: {
  children: React.ReactNode;
  categorias: Categoria[];
  centros: Opcao[];
  hoje: string;
}) {
  const [estado, enviar, enviando] = useActionState<ResultadoLote, FormData>(editarSelecionadosAcao, {});
  const [marcados, setMarcados] = useState(0);
  const [campo, setCampo] = useState<(typeof CAMPOS)[number]['valor']>('categoria');
  const [status, setStatus] = useState<'pago' | 'previsto'>('pago');
  const [categoriaId, setCategoriaId] = useState('');

  const contar = (form: HTMLFormElement) => setMarcados(form.querySelectorAll('input[name="ids"]:checked').length);
  const marcarTodos = (form: HTMLFormElement, valor: boolean) => {
    form.querySelectorAll<HTMLInputElement>('input[name="ids"]').forEach((i) => (i.checked = valor));
    contar(form);
  };
  const categoria = categorias.find((c) => c.id === categoriaId);

  return (
    <form
      onChange={(e) => contar(e.currentTarget)}
      onSubmit={(e) => {
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        startTransition(() => enviar(dados));
      }}
    >
      <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
        <button type="button" className="font-semibold underline" onClick={(e) => marcarTodos(e.currentTarget.form!, true)}>
          Marcar todos
        </button>
        {marcados > 0 && (
          <button type="button" className="font-semibold underline" onClick={(e) => marcarTodos(e.currentTarget.form!, false)}>
            Limpar seleção
          </button>
        )}
        <span className="text-texto-suave">{marcados === 0 ? 'Marque os lançamentos que quer mudar de uma vez.' : `${marcados} marcado${marcados === 1 ? '' : 's'}`}</span>
      </div>

      {marcados > 0 && (
        <section className="painel mb-4 grid min-w-0 gap-3 sm:grid-cols-2" aria-label="Editar selecionados">
          <h2 className="text-lg font-bold sm:col-span-2">Editar selecionados</h2>
          <label className="block min-w-0">
            <span className="rotulo">O que mudar</span>
            <select name="campo" className="campo" value={campo} onChange={(e) => setCampo(e.target.value as typeof campo)}>
              {CAMPOS.map((c) => (
                <option key={c.valor} value={c.valor}>
                  {c.texto}
                </option>
              ))}
            </select>
          </label>

          {campo === 'categoria' && (
            <>
              <label className="block min-w-0">
                <span className="rotulo">Categoria</span>
                <select name="categoriaId" className="campo" value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} required>
                  <option value="">Escolha</option>
                  {(['despesa', 'receita'] as const).map((t) => (
                    <optgroup key={t} label={t === 'despesa' ? 'Despesas' : 'Receitas'}>
                      {categorias
                        .filter((c) => c.tipo === t)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nome}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="block min-w-0">
                <span className="rotulo">Subcategoria</span>
                <select name="subcategoriaId" className="campo" defaultValue="" key={categoriaId}>
                  <option value="">Nenhuma</option>
                  {categoria?.subcategorias.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nome}
                    </option>
                  ))}
                </select>
              </label>
              <p className="ajuda sm:col-span-2">A categoria precisa ser do mesmo tipo (receita ou despesa) e do mesmo caixa. Os que não servirem são pulados.</p>
            </>
          )}

          {campo === 'centroCusto' && (
            <label className="block min-w-0">
              <span className="rotulo">Centro de custo</span>
              <select name="centroCustoId" className="campo" defaultValue="">
                <option value="">Nenhum (tirar o centro de custo)</option>
                {centros.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </label>
          )}

          {campo === 'status' && (
            <>
              <label className="block min-w-0">
                <span className="rotulo">Mudar para</span>
                <select name="status" className="campo" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                  <option value="pago">Pago ou recebido</option>
                  <option value="previsto">Previsto</option>
                </select>
              </label>
              {status === 'pago' && (
                <label className="block min-w-0">
                  <span className="rotulo">Data do pagamento</span>
                  <input name="dataPagamento" type="date" defaultValue={hoje} className="campo" required />
                  <span className="ajuda mt-1 block">Usa a conta de cada lançamento. Quem não tem conta é pulado.</span>
                </label>
              )}
            </>
          )}

          <div className="grid min-w-0 gap-2 sm:col-span-2">
            <button type="submit" disabled={enviando} className="botao-principal w-full whitespace-normal sm:w-auto">
              {enviando ? 'Salvando…' : 'Aplicar aos selecionados'}
            </button>
          </div>
        </section>
      )}

      <div aria-live="polite" className="mb-4 min-w-0">
        {estado.erro && <p className="painel font-semibold text-vermelho">{estado.erro}</p>}
        {estado.ok && !estado.erro && (
          <div className="painel min-w-0">
            <p className="font-semibold text-pasto">{estado.ok}</p>
            {estado.pulados && estado.pulados.length > 0 && (
              <ul className="mt-2 grid gap-1 text-sm">
                {estado.pulados.map((p) => (
                  <li key={p.id} className="min-w-0 break-words">
                    <Link href={`/financeiro/lancamentos/${p.id}`} className="font-semibold underline">
                      {p.descricao}
                    </Link>
                    : {p.motivo}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {children}
    </form>
  );
}
