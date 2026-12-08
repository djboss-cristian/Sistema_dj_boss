/**
 * Diária da equipe: uma despesa prevista por pessoa escalada, ligada ao show.
 * Dias de viagem = do dia da primeira saída ao dia da última chegada (os dois contam); sem deslocamento, 1 dia.
 */
import { and, eq, ne, sql } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { caixa, evento, lancamento } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { criarLancamento } from '@djboss/financeiro';
import { equipeDoShow } from './eventos';
import { PedidoInvalido } from './recibo';

const MAX_DIAS = 60;
const diaDe = (ts: string) => ts.slice(0, 10);
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

/** Dias da viagem, contando o primeiro e o último. Sem deslocamentos: 1 (o dia do show). */
export function diasDeViagem(deslocamentos: { saida: string; chegada: string }[], dataShow: string): number {
  if (deslocamentos.length === 0) return 1;
  const inicio = deslocamentos.map((d) => diaDe(d.saida)).sort()[0]!;
  const fim = deslocamentos.map((d) => diaDe(d.chegada)).sort().at(-1)!;
  // Dados fora de ordem (chegada antes da saída) não zeram nem negativam: no mínimo 1 dia.
  return Math.max(1, diasEntre(inicio, fim) + 1);
}

export const descricaoDaDiaria = (nome: string) => `Diária da equipe: ${nome}`;

/**
 * Lança a diária (dias × valor por dia) de cada pessoa da equipe do show que ainda não tem.
 * "Já tem": mesma descrição, no mesmo show, em lançamento não cancelado. Passa pelo caminho normal do financeiro.
 */
export async function lancarDiarias(
  db: Db,
  a: Acesso,
  d: { eventoId: string; dias: number; valorDiaCentavos: number; categoriaId: string },
): Promise<{ criados: number; jaTinham: number }> {
  exigir(a, 'financeiro', 'editar');
  // Acesso à agenda e ao show (quem não vê o show leva "Show não encontrado").
  const equipe = (await equipeDoShow(db, a, d.eventoId)).filter((m) => m.origem === 'equipe');
  if (!Number.isInteger(d.dias) || d.dias < 1 || d.dias > MAX_DIAS) throw new PedidoInvalido(`Dias: de 1 a ${MAX_DIAS}.`);
  if (!Number.isSafeInteger(d.valorDiaCentavos) || d.valorDiaCentavos <= 0) throw new PedidoInvalido('Informe um valor por dia maior que zero.');
  if (!/^[0-9a-f-]{36}$/.test(d.categoriaId)) throw new PedidoInvalido('Escolha a categoria.');
  if (equipe.length === 0) throw new PedidoInvalido('Este show não tem equipe escalada.');

  const [e] = await db.select({ data: evento.data }).from(evento).where(and(eq(evento.id, d.eventoId), vivo(evento)));
  if (!e) throw new PedidoInvalido('Show não encontrado.');

  return executarComo(db, a.usuarioId, async (tx) => {
    // Duplo envio do formulário: o segundo espera o primeiro terminar e então vê o que ele criou.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`diarias:${d.eventoId}`}))`);
    const [pj] = await tx
      .select({ id: caixa.id })
      .from(caixa)
      .where(and(eq(caixa.tipo, 'operacional_pj'), eq(caixa.ativo, true)));
    if (!pj) throw new PedidoInvalido('Cadastre o caixa Operacional PJ no Financeiro antes de lançar as diárias.');
    const existentes = await tx
      .select({ descricao: lancamento.descricao })
      .from(lancamento)
      .where(and(eq(lancamento.eventoId, d.eventoId), ne(lancamento.status, 'cancelado'), vivo(lancamento)));
    // Pessoas com o mesmo nome têm a mesma descrição: conta quantas já existem e gasta uma por pessoa.
    const existentesPorDescricao = new Map<string, number>();
    for (const l of existentes) existentesPorDescricao.set(l.descricao, (existentesPorDescricao.get(l.descricao) ?? 0) + 1);
    let criados = 0;
    let jaTinham = 0;
    for (const m of equipe) {
      const descricao = descricaoDaDiaria(m.nome.trim() || m.funcao || 'Pessoa da equipe');
      const sobra = existentesPorDescricao.get(descricao) ?? 0;
      if (sobra > 0) {
        existentesPorDescricao.set(descricao, sobra - 1);
        jaTinham++;
        continue;
      }
      await criarLancamento(tx, a, {
        tipo: 'despesa',
        tipoDespesa: 'por_evento',
        descricao,
        categoriaId: d.categoriaId,
        valorCentavos: d.dias * d.valorDiaCentavos,
        vencimento: e.data,
        caixaId: pj.id,
        formaPagamento: 'pix',
        eventoId: d.eventoId,
      });
      criados++;
    }
    return { criados, jaTinham };
  });
}
