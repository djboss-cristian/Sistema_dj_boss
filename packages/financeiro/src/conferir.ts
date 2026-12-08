/**
 * Validações comuns ao lançamento criado à mão e ao criado pela confirmação do cupom.
 * Uso interno do pacote: não é exportado pelo index.
 */
import { and, eq } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { caixa, categoria, evento } from '@djboss/db/schema';
import { escopoDoTipoCaixa } from './escopo';
import { conferirCentroCusto } from './rateio';

/** PJ e PF não se misturam: a categoria precisa ser do mesmo lado do caixa. */
export const ERRO_ESCOPO = 'Esta categoria é do outro caixa (PJ ou PF). Escolha uma categoria do mesmo caixa do lançamento.';

/** A categoria precisa ser do tipo do lançamento e do mesmo lado (PJ ou PF) do caixa. */
export async function conferirCategoria(tx: Db, categoriaId: string, tipo: 'receita' | 'despesa', tipoCaixa: (typeof caixa.$inferSelect)['tipo']) {
  const [cat] = await tx.select().from(categoria).where(eq(categoria.id, categoriaId));
  if (!cat || cat.tipo !== tipo) throw new Error('Escolha uma categoria de ' + (tipo === 'receita' ? 'receita.' : 'despesa.'));
  if (cat.escopo !== escopoDoTipoCaixa(tipoCaixa)) throw new Error(ERRO_ESCOPO);
  return cat;
}

/** Show ou centro de custo (um dos dois, nunca os dois), e que exista. */
export async function conferirShowOuCentro(tx: Db, eventoId: string | null, centroCustoId: string | null) {
  if (eventoId && centroCustoId) throw new Error('Escolha o show ou o centro de custo, não os dois.');
  if (eventoId) {
    const [ev] = await tx.select({ id: evento.id }).from(evento).where(and(eq(evento.id, eventoId), vivo(evento)));
    if (!ev) throw new Error('Show não encontrado.');
  }
  if (centroCustoId) await conferirCentroCusto(tx, centroCustoId);
}
