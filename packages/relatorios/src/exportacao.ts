/**
 * Exportações: para o contador (lançamentos com colunas fixas) e os relatórios DRE, mês a mês,
 * shows e dívidas, em CSV, XLSX ou PDF. Toda exportação fica na auditoria (quem, quando, o quê).
 * "Exportar tudo" (todos os lançamentos ou a base do CRM) é só do administrador e só depois de
 * confirmar o código do app autenticador (a tela confere o código e avisa aqui).
 */
import { inArray } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { anexo, auditoria } from '@djboss/db/schema';
import { AcessoNegado, ehAdministrador, executarComo, type Acesso } from '@djboss/core';
import { listarClientes } from '@djboss/crm';
import {
  dre,
  hojeEmSaoPaulo,
  listarContas,
  listarLancamentos,
  mesDe,
  NOMES_FORMA,
  type Escopo,
  type LinhaLancamento,
  type StatusExibido,
} from '@djboss/financeiro';
import { paraCsv, paraPdf, paraXlsx, type Celula, type Tabela } from './arquivos';
import { painelDeDividas } from './dividas';
import { exigirRelatorioFinanceiro, mesAMes } from './financeiro';
import { ultimoDiaDoMes } from './periodos';
import { relatorioDeShows } from './shows';

export { paraCsv, paraPdf, paraXlsx, type Tabela, type TipoColuna } from './arquivos';

export const RELATORIOS_EXPORTAVEIS = ['contador', 'dre', 'mes-a-mes', 'shows', 'dividas', 'carteira', 'tudo-lancamentos', 'tudo-crm'] as const;
export type RelatorioExportavel = (typeof RELATORIOS_EXPORTAVEIS)[number];
export const FORMATOS_EXPORTACAO = ['csv', 'xlsx', 'pdf'] as const;
export type FormatoExportacao = (typeof FORMATOS_EXPORTACAO)[number];

export const NOMES_RELATORIO: Record<RelatorioExportavel, string> = {
  contador: 'Lançamentos para o contador',
  dre: 'DRE',
  'mes-a-mes': 'Mês a mês',
  shows: 'Shows',
  dividas: 'Dívidas',
  carteira: 'Minha carteira de clientes',
  'tudo-lancamentos': 'Todos os lançamentos',
  'tudo-crm': 'Base do CRM',
};

export interface FiltrosExportacao {
  escopo?: Escopo;
  /** aaaa-mm-dd. Sem período: o mês atual. */
  de?: string;
  ate?: string;
  hoje?: string;
}

export interface PedidoExportacao {
  relatorio: RelatorioExportavel;
  formato: FormatoExportacao;
  filtros: FiltrosExportacao;
  /** Só para "exportar tudo": a tela confirmou o código do app autenticador. */
  codigoConfirmado?: boolean;
}

export interface ArquivoExportado {
  nome: string;
  tipoMime: string;
  bytes: Uint8Array;
}

const NOMES_STATUS: Record<StatusExibido, string> = {
  previsto: 'Previsto',
  atrasado: 'Atrasado',
  pendente_valor: 'Sem valor',
  pago: 'Pago',
  cancelado: 'Cancelado',
};
const NOMES_TIPO: Record<LinhaLancamento['tipo'], string> = {
  receita: 'Receita',
  despesa: 'Despesa',
  transferencia: 'Transferência',
  pagamento_fatura: 'Pagamento de fatura',
};
const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const mesAno = (d: string) => `${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Lançamentos com as colunas combinadas com o contador. */
async function tabelaDeLancamentos(db: Db, a: Acesso, titulo: string, subtitulo: string, ls: LinhaLancamento[]): Promise<Tabela> {
  const contas = new Map((await listarContas(db, a, { incluirInativos: true })).map((c) => [c.id, c.apelido]));
  const comAnexo = new Set(
    ls.length
      ? (await db.selectDistinct({ id: anexo.lancamentoId }).from(anexo).where(inArray(anexo.lancamentoId, ls.map((l) => l.id)))).map((x) => x.id)
      : [],
  );
  return {
    titulo,
    subtitulo,
    colunas: [
      { titulo: 'Data', tipo: 'data' },
      { titulo: 'Competência', tipo: 'texto' },
      { titulo: 'Descrição', tipo: 'texto' },
      { titulo: 'Tipo', tipo: 'texto' },
      { titulo: 'Categoria', tipo: 'texto' },
      { titulo: 'Valor', tipo: 'reais' },
      { titulo: 'Forma de pagamento', tipo: 'texto' },
      { titulo: 'Conta ou cartão', tipo: 'texto' },
      { titulo: 'Caixa', tipo: 'texto' },
      { titulo: 'Status', tipo: 'texto' },
      { titulo: 'Comprovante', tipo: 'texto' },
    ],
    linhas: ls.map((l) => {
      // Mesmo critério dos relatórios: compra no cartão na data da compra, pago na data do pagamento.
      const data = l.cartaoId ? (l.dataCompra ?? l.vencimento) : l.status === 'pago' ? (l.dataPagamento ?? l.vencimento) : l.vencimento;
      const sinal = l.tipo === 'despesa' || l.tipo === 'pagamento_fatura' ? -1 : 1;
      return [
        data,
        mesAno(l.competencia),
        l.descricao,
        NOMES_TIPO[l.tipo],
        [l.categoriaNome, l.subcategoriaNome].filter(Boolean).join(' › '),
        l.valorCentavos == null ? null : sinal * l.valorCentavos,
        NOMES_FORMA[l.formaPagamento],
        l.cartaoApelido ? `Cartão ${l.cartaoApelido}` : l.contaId ? (contas.get(l.contaId) ?? '') : '',
        l.tipo === 'transferencia' ? `${l.caixaNome} → ${l.caixaDestinoNome}` : l.caixaNome,
        NOMES_STATUS[l.statusExibido],
        comAnexo.has(l.id) ? 'Sim' : 'Não',
      ];
    }),
  };
}

function periodo(f: FiltrosExportacao, hoje: string) {
  const de = f.de ?? mesDe(hoje);
  const ate = f.ate ?? ultimoDiaDoMes(de);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(ate) || ate < de) throw new Error('Período inválido.');
  return { de, ate };
}

async function montar(db: Db, a: Acesso, p: PedidoExportacao, hoje: string): Promise<{ tabelas: Tabela[]; base: string }> {
  const escopo = p.filtros.escopo ?? 'pj';
  const doEscopo = escopo.toUpperCase();
  switch (p.relatorio) {
    case 'contador': {
      exigirRelatorioFinanceiro(a);
      const { de, ate } = periodo(p.filtros, hoje);
      const ls = await listarLancamentos(db, a, { escopo, de, ate, hoje });
      const t = await tabelaDeLancamentos(db, a, `Contador ${doEscopo}`, `Lançamentos ${doEscopo}, competência de ${mesAno(de)} a ${mesAno(ate)}`, ls);
      return { tabelas: [t], base: `contador-${escopo}-${de}-a-${ate}` };
    }
    case 'dre': {
      exigirRelatorioFinanceiro(a);
      const { de, ate } = periodo(p.filtros, hoje);
      const d = await dre(db, a, { escopo, de: mesDe(de), ate: mesDe(ate) });
      const grupo = (nome: string, ls: { nome: string; totalCentavos: number }[], sinal: 1 | -1): Celula[][] =>
        ls.map((l) => [nome, l.nome, sinal * l.totalCentavos]);
      const linhas: Celula[][] = [
        ...grupo('Receitas', d.receitas, 1),
        ['Receitas', 'Total de receitas', d.receitasCentavos],
        ...grupo('Custos dos shows', d.custos, -1),
        ['Custos dos shows', 'Total de custos', -d.custosCentavos],
        ['Resultado bruto', '', d.resultadoBrutoCentavos],
        ...grupo('Despesas', d.despesas, -1),
        ['Despesas', 'Total de despesas', -d.despesasCentavos],
        ['Resultado do período', '', d.resultadoCentavos],
      ];
      const t: Tabela = {
        titulo: `DRE ${doEscopo}`,
        subtitulo: `Competência de ${mesAno(de)} a ${mesAno(ate)}${d.margemBp != null ? ` · margem ${(d.margemBp / 100).toFixed(1).replace('.', ',')}%` : ''}${d.semValor ? ` · ${d.semValor} despesa(s) sem valor fora dos totais` : ''}`,
        colunas: [
          { titulo: 'Grupo', tipo: 'texto' },
          { titulo: 'Categoria', tipo: 'texto' },
          { titulo: 'Valor', tipo: 'reais' },
        ],
        linhas,
      };
      return { tabelas: [t], base: `dre-${escopo}-${de}-a-${ate}` };
    }
    case 'mes-a-mes': {
      const ate = mesDe(p.filtros.ate ?? hoje);
      const m = await mesAMes(db, a, { escopo, ate });
      const colMeses = m.meses.map((x) => ({ titulo: mesAno(x.mes), tipo: 'reais' as const }));
      const t: Tabela = {
        titulo: `Mês a mês ${doEscopo}`,
        subtitulo: `${mesAno(m.meses[0]!.mes)} a ${mesAno(ate)}`,
        colunas: [{ titulo: 'Linha', tipo: 'texto' }, ...colMeses, { titulo: 'Total', tipo: 'reais' }],
        linhas: [
          ['Entradas', ...m.meses.map((x) => x.entradasCentavos), m.meses.reduce((s, x) => s + x.entradasCentavos, 0)],
          ['Saídas', ...m.meses.map((x) => -x.saidasCentavos), -m.meses.reduce((s, x) => s + x.saidasCentavos, 0)],
          ['Resultado', ...m.meses.map((x) => x.resultadoCentavos), m.meses.reduce((s, x) => s + x.resultadoCentavos, 0)],
          ...m.categorias.map((c): Celula[] => {
            const s = c.tipo === 'despesa' ? -1 : 1;
            return [c.nome, ...c.valores.map((v) => s * v), s * c.totalCentavos];
          }),
        ],
      };
      return { tabelas: [t], base: `mes-a-mes-${escopo}-ate-${ate.slice(0, 7)}` };
    }
    case 'shows': {
      const de = p.filtros.de ?? `${hoje.slice(0, 4)}-01-01`;
      const ate = p.filtros.ate ?? `${hoje.slice(0, 4)}-12-31`;
      const r = await relatorioDeShows(db, a, { de, ate });
      const valores = r.comValores;
      const t: Tabela = {
        titulo: 'Shows confirmados',
        subtitulo: `${dataBR(de)} a ${dataBR(ate)} · ${r.confirmados.quantidade} show(s) · só os verdes contam${valores ? '' : ' · sem valores (sem acesso ao Financeiro)'}`,
        colunas: [
          { titulo: 'Data', tipo: 'data' },
          { titulo: 'Show', tipo: 'texto' },
          { titulo: 'Cidade', tipo: 'texto' },
          { titulo: 'Contratante', tipo: 'texto' },
          ...(valores
            ? ([
                { titulo: 'Cachê', tipo: 'reais' },
                { titulo: 'Comissão', tipo: 'reais' },
                { titulo: 'Custos', tipo: 'reais' },
                { titulo: 'Resultado', tipo: 'reais' },
                { titulo: 'Margem', tipo: 'percentual' },
              ] as const)
            : []),
        ],
        linhas: r.shows.map((s) => [
          s.data,
          s.nome,
          s.cidade,
          s.contratante,
          ...(valores ? [s.cacheCentavos, s.comissaoCentavos, s.custosCentavos, s.resultadoCentavos, s.margemBp] : []),
        ]),
      };
      return { tabelas: [t], base: `shows-${de}-a-${ate}` };
    }
    case 'dividas': {
      const r = await painelDeDividas(db, a, { hoje });
      const t: Tabela = {
        titulo: 'Dívidas',
        subtitulo: `Situação em ${dataBR(hoje)}`,
        colunas: [
          { titulo: 'Descrição', tipo: 'texto' },
          { titulo: 'Caixa', tipo: 'texto' },
          { titulo: 'Pagas', tipo: 'numero' },
          { titulo: 'Total de parcelas', tipo: 'numero' },
          { titulo: 'Falta pagar', tipo: 'reais' },
          { titulo: 'Pago no ano', tipo: 'reais' },
          { titulo: 'Total do contrato', tipo: 'reais' },
          { titulo: 'Juros', tipo: 'reais' },
          { titulo: 'Situação', tipo: 'texto' },
        ],
        linhas: [...r.abertas, ...r.quitadas].map((d) => [
          d.descricao,
          d.caixaNome,
          d.pagas,
          d.totalParcelas,
          d.faltaPagarCentavos,
          d.pagoNoAnoCentavos,
          d.totalContratoCentavos,
          d.jurosCentavos,
          d.quitada ? 'Quitada' : d.totalParcelas == null ? 'Sem prazo' : 'Em aberto',
        ]),
      };
      return { tabelas: [t], base: `dividas-${hoje}` };
    }
    case 'tudo-lancamentos': {
      const ls = await listarLancamentos(db, a, { hoje });
      const t = await tabelaDeLancamentos(db, a, 'Todos os lançamentos', `Todos os caixas (PJ e PF), todo o histórico, em ${dataBR(hoje)}`, ls);
      return { tabelas: [t], base: `todos-os-lancamentos-${hoje}` };
    }
    case 'carteira':
    case 'tudo-crm': {
      // listarClientes já limita à carteira de quem pede (o administrador vê a base toda).
      const cs = await listarClientes(db, a);
      const carteira = p.relatorio === 'carteira' && !ehAdministrador(a);
      const t: Tabela = {
        titulo: carteira ? 'Minha carteira de clientes' : 'Base do CRM',
        subtitulo: carteira ? `Clientes da carteira de ${a.nome}, em ${dataBR(hoje)}` : `Todos os clientes, em ${dataBR(hoje)}`,
        colunas: [
          { titulo: 'Nome', tipo: 'texto' },
          { titulo: 'Nome fantasia', tipo: 'texto' },
          { titulo: 'Cidade', tipo: 'texto' },
          { titulo: 'UF', tipo: 'texto' },
          { titulo: 'Carteira', tipo: 'texto' },
          { titulo: 'Etiquetas', tipo: 'texto' },
          { titulo: 'Cadastro incompleto', tipo: 'texto' },
        ],
        linhas: cs.map((x) => [x.nome, x.fantasia, x.cidade, x.uf, x.carteiraNome, x.etiquetas.map((e) => e.nome).join(', '), x.cadastroIncompleto ? 'Sim' : 'Não']),
      };
      return { tabelas: [t], base: carteira ? `minha-carteira-${hoje}` : `base-do-crm-${hoje}` };
    }
  }
}

const MIME: Record<FormatoExportacao, string> = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

/** Gera o arquivo pedido e registra a exportação na auditoria. */
export async function exportar(db: Db, a: Acesso, p: PedidoExportacao): Promise<ArquivoExportado> {
  if (!(RELATORIOS_EXPORTAVEIS as readonly string[]).includes(p.relatorio)) throw new Error('Escolha o que exportar.');
  if (!(FORMATOS_EXPORTACAO as readonly string[]).includes(p.formato)) throw new Error('Escolha o formato.');
  if (p.filtros.escopo && p.filtros.escopo !== 'pj' && p.filtros.escopo !== 'pf') throw new Error('Caixa inválido.');
  // Para o administrador, a "carteira" é a base toda do CRM: também pede o código.
  const tudo = p.relatorio.startsWith('tudo-') || (p.relatorio === 'carteira' && ehAdministrador(a));
  if (p.relatorio.startsWith('tudo-') && !ehAdministrador(a)) throw new AcessoNegado();
  if (tudo && !p.codigoConfirmado) throw new Error('Exportar tudo pede o código do app autenticador.');
  const hoje = p.filtros.hoje ?? hojeEmSaoPaulo();
  const { tabelas, base } = await montar(db, a, p, hoje);
  const bytes =
    p.formato === 'csv' ? paraCsv(tabelas[0]!) : p.formato === 'xlsx' ? await paraXlsx(tabelas) : await paraPdf(tabelas[0]!, hoje);
  const nome = `${base}.${p.formato}`;
  await executarComo(db, a.usuarioId, (tx) =>
    tx.insert(auditoria).values({
      usuarioId: a.usuarioId,
      tabela: 'exportacao',
      registroId: p.relatorio,
      acao: 'EXPORTAR',
      depois: { formato: p.formato, arquivo: nome, linhas: tabelas.reduce((s, t) => s + t.linhas.length, 0), filtros: p.filtros, codigoConfirmado: tudo },
    }),
  );
  return { nome, tipoMime: MIME[p.formato], bytes };
}
