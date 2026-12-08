import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { z } from 'zod';
import { vivo, type Db } from '@djboss/db';
import { conta, lancamento, pessoa } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { caixasDoEscopo, type Escopo } from './escopo';
import { FORMAS_PAGAMENTO, type FormaPagamento } from './lancamentos';
import { validar } from './validar';

export interface AReembolsar {
  pessoaId: string;
  nome: string;
  totalCentavos: number;
  lancamentos: { id: string; descricao: string; valorCentavos: number; data: string }[];
}

const MENSAGEM_PESSOA = 'Escolha despesas da mesma pessoa que ainda não foram reembolsadas.';

/**
 * Despesas pagas do bolso de uma pessoa e ainda não reembolsadas (previstas), agrupadas por pessoa.
 * Só entram os caixas do escopo. A despesa já conta no custo do mês, mas só sai do caixa no reembolso.
 */
export async function aReembolsar(db: Db, acesso: Acesso, escopo: Escopo): Promise<AReembolsar[]> {
  exigir(acesso, 'financeiro', 'ver');
  const caixas = await caixasDoEscopo(db, escopo);
  if (!caixas.length) return [];
  const linhas = await db
    .select({
      id: lancamento.id,
      descricao: lancamento.descricao,
      valor: lancamento.valorCentavos,
      vencimento: lancamento.vencimento,
      pessoaId: pessoa.id,
      nome: pessoa.nomeCompleto,
    })
    .from(lancamento)
    .innerJoin(pessoa, eq(pessoa.id, lancamento.pagoPorPessoaId))
    .where(
      and(
        eq(lancamento.status, 'previsto'),
        eq(lancamento.tipo, 'despesa'),
        vivo(lancamento),
        inArray(lancamento.caixaId, caixas),
      ),
    )
    .orderBy(asc(pessoa.nomeCompleto), asc(lancamento.vencimento), asc(lancamento.criadoEm));
  const grupos = new Map<string, AReembolsar>();
  for (const l of linhas) {
    let g = grupos.get(l.pessoaId);
    if (!g) {
      g = { pessoaId: l.pessoaId, nome: l.nome, totalCentavos: 0, lancamentos: [] };
      grupos.set(l.pessoaId, g);
    }
    const valor = l.valor ?? 0;
    g.totalCentavos += valor;
    g.lancamentos.push({ id: l.id, descricao: l.descricao, valorCentavos: valor, data: l.vencimento });
  }
  return [...grupos.values()];
}

const esquemaReembolso = z.object({
  lancamentoIds: z.array(z.uuid()).min(1, MENSAGEM_PESSOA),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data do reembolso.'),
  contaId: z.uuid('Escolha a conta de onde saiu o reembolso.'),
  formaPagamento: z.enum(FORMAS_PAGAMENTO, 'Escolha a forma de pagamento.'),
});

/**
 * Paga o reembolso: marca as despesas como pagas na data e na conta. Tudo ou nada, numa transação,
 * com as linhas travadas. Precisam ser da mesma pessoa, previstas, e a conta do mesmo caixa delas.
 */
export async function reembolsar(
  db: Db,
  acesso: Acesso,
  d: { lancamentoIds: string[]; data: string; contaId: string; formaPagamento: FormaPagamento },
): Promise<void> {
  exigir(acesso, 'financeiro', 'editar');
  const dados = validar(esquemaReembolso, d);
  const ids = [...new Set(dados.lancamentoIds)];
  await executarComo(db, acesso.usuarioId, async (tx) => {
    const ls = await tx
      .select()
      .from(lancamento)
      .where(and(inArray(lancamento.id, ids), vivo(lancamento), ne(lancamento.status, 'cancelado')))
      .orderBy(asc(lancamento.criadoEm), asc(lancamento.id))
      .for('update');
    const pessoaId = ls[0]?.pagoPorPessoaId;
    if (
      ls.length !== ids.length ||
      !pessoaId ||
      ls.some((l) => l.pagoPorPessoaId !== pessoaId || l.status !== 'previsto' || l.tipo !== 'despesa' || l.cartaoId)
    ) {
      throw new Error(MENSAGEM_PESSOA);
    }
    if (ls.some((l) => l.valorCentavos == null)) throw new Error('Informe o valor das despesas antes de reembolsar.');
    const [ct] = await tx.select().from(conta).where(eq(conta.id, dados.contaId));
    if (!ct || ls.some((l) => l.caixaId !== ct.caixaId)) throw new Error('A conta escolhida é de outro caixa.');
    await tx
      .update(lancamento)
      .set({
        status: 'pago',
        dataPagamento: dados.data,
        contaId: ct.id,
        formaPagamento: dados.formaPagamento,
        atualizadoPor: acesso.usuarioId,
        atualizadoEm: new Date(),
      })
      .where(inArray(lancamento.id, ids));
  });
}

/** Pessoas que podem aparecer em "Pago por" (quem edita o Financeiro não precisa do módulo de pessoas). */
export async function pessoasParaPagoPor(db: Db, acesso: Acesso): Promise<{ id: string; nome: string }[]> {
  exigir(acesso, 'financeiro', 'editar');
  const linhas = await db
    .select({ id: pessoa.id, nome: pessoa.nomeCompleto })
    .from(pessoa)
    .where(vivo(pessoa))
    .orderBy(asc(pessoa.nomeCompleto));
  return linhas;
}
