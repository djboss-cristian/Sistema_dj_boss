import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste } from '@djboss/db/teste';
import { caixa, categoria, evento, usuario } from '@djboss/db/schema';
import { eq } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { AcessoNegado, carregarAcesso, criarUsuario, type Acesso } from '@djboss/core';
import { criarLancamento } from '@djboss/financeiro';
import { criarCliente } from './clientes';
import { criarNegociacao, moverEtapa } from './funil';
import { registrarMensagem } from './mensagens';
import { linhaDoTempo } from './linha-do-tempo';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let ana: Acesso;
let bruno: Acesso;
let casa: string;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
  ana = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Ana Vendas', email: 'ana@exemplo.test', papel: 'vendedor' }));
  bruno = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Bruno Vendas', email: 'bruno@exemplo.test', papel: 'vendedor' }));
  casa = await criarCliente(db, ana, { nome: 'Casa Exemplo', cidade: 'Curitiba', uf: 'PR' });
});
afterAll(() => fechar());

describe('linha do tempo do cliente', () => {
  it('junta show, negociação, mensagem e pagamento em ordem decrescente; pagamento só para quem vê o Financeiro', async () => {
    // Caixa PJ para o lançamento (o banco de teste não semeia caixas).
    const [cx] = await db
      .insert(caixa)
      .values({ nome: 'Operacional PJ', tipo: 'operacional_pj' })
      .returning({ id: caixa.id });
    const caixaId = cx!.id;
    // Negociação com uma mudança de etapa.
    const neg = await criarNegociacao(db, ana, { clienteId: casa, titulo: 'Formatura de dezembro', valorCentavos: 900000 });
    await moverEtapa(db, ana, neg, 'proposta');
    // Show confirmado da casa.
    const [ev] = await db
      .insert(evento)
      .values({ nome: 'Formatura Exemplo', data: '2027-12-12', cidade: 'Curitiba', uf: 'PR', clienteId: casa, cacheCentavos: 900000, status: 'verde', criadoPor: dono.usuarioId })
      .returning({ id: evento.id });
    // Pagamento (receita paga) ligado ao show.
    const [cat] = await db
      .insert(categoria)
      .values({ nome: 'Cachê', tipo: 'receita', escopo: 'pj' })
      .returning({ id: categoria.id });
    await criarLancamento(db, dono, {
      tipo: 'receita',
      caixaId,
      categoriaId: cat!.id,
      descricao: 'Cachê Formatura Exemplo',
      valorCentavos: 900000,
      vencimento: '2027-12-12',
      formaPagamento: 'pix',
      pago: true,
      dataPagamento: '2027-12-12',
      eventoId: ev!.id,
    });
    // Mensagem registrada.
    await registrarMensagem(db, ana, { clienteId: casa, negociacaoId: neg, texto: 'Proposta enviada!', telefone: '5541999998888' });

    const itens = await linhaDoTempo(db, ana, casa);
    const tipos = new Set(itens.map((i) => i.tipo));
    expect(tipos.has('show')).toBe(true);
    expect(tipos.has('negociacao')).toBe(true);
    expect(tipos.has('mensagem')).toBe(true);
    // Ordem: mais recente primeiro (compare os instantes).
    const tempos = itens.map((i) => new Date(i.quando).getTime());
    expect(itens.length).toBeGreaterThanOrEqual(4);
    expect(tempos.every((t, idx) => idx === 0 || tempos[idx - 1]! >= t)).toBe(true);
    // Vendedor nunca vê pagamento.
    expect(itens.some((i) => i.tipo === 'pagamento')).toBe(false);

    const doDono = await linhaDoTempo(db, dono, casa);
    expect(doDono.some((i) => i.tipo === 'pagamento')).toBe(true);
    expect(doDono.find((i) => i.tipo === 'pagamento')?.detalhe).toContain('2027');

    await expect(linhaDoTempo(db, bruno, casa)).rejects.toThrow(AcessoNegado);
  });
});
