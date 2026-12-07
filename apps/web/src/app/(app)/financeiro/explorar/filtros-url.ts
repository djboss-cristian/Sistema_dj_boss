import { FORMAS_PAGAMENTO, somarDias, somarMeses, type Escopo, type FiltrosGastos } from '@djboss/financeiro';

type Parametros = Record<string, string | string[] | undefined>;

const ehData = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const ehId = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const varios = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);
const um = (v: string | string[] | undefined) => varios(v)[0] ?? '';

/**
 * Filtros de Explorar gastos a partir do endereço da página (de, ate, categoria, show, centro, cartao, conta, forma, etiqueta).
 * Sem período, abre no mês atual. Valor que não parece certo é ignorado (a validação de verdade é a do servidor).
 */
export function filtrosDaUrl(sp: Parametros, escopo: Escopo, hoje: string): FiltrosGastos {
  const mes = `${hoje.slice(0, 7)}-01`;
  const f: FiltrosGastos = {
    de: ehData(um(sp.de)) ? um(sp.de) : mes,
    ate: ehData(um(sp.ate)) ? um(sp.ate) : somarDias(somarMeses(mes, 1), -1),
    escopo,
  };
  const categorias = varios(sp.categoria).filter(ehId);
  if (categorias.length) f.categoriaIds = categorias;
  const etiquetas = varios(sp.etiqueta).filter(ehId);
  if (etiquetas.length) f.etiquetaIds = etiquetas;
  if (ehId(um(sp.show))) f.eventoId = um(sp.show);
  if (ehId(um(sp.centro))) f.centroCustoId = um(sp.centro);
  if (ehId(um(sp.cartao))) f.cartaoId = um(sp.cartao);
  if (ehId(um(sp.conta))) f.contaId = um(sp.conta);
  const forma = um(sp.forma);
  if ((FORMAS_PAGAMENTO as readonly string[]).includes(forma)) f.formaPagamento = forma as (typeof FORMAS_PAGAMENTO)[number];
  return f;
}

/** O caminho contrário: o endereço que reproduz o filtro (filtro salvo, exportação, links). */
export function parametrosDoFiltro(f: FiltrosGastos): URLSearchParams {
  const p = new URLSearchParams({ de: f.de, ate: f.ate });
  for (const id of f.categoriaIds ?? []) p.append('categoria', id);
  for (const id of f.etiquetaIds ?? []) p.append('etiqueta', id);
  if (f.eventoId) p.set('show', f.eventoId);
  if (f.centroCustoId) p.set('centro', f.centroCustoId);
  if (f.cartaoId) p.set('cartao', f.cartaoId);
  if (f.contaId) p.set('conta', f.contaId);
  if (f.formaPagamento) p.set('forma', f.formaPagamento);
  return p;
}
