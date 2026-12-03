import { criarBancoDeTeste } from '@djboss/db/teste';
import { usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import { carregarAcesso, criarUsuario, definirPermissao, type Acesso } from '@djboss/core';
import { criarCaixasPadrao, criarCartao, criarConta, listarCaixas } from './cadastros';
import { garantirCategoriasPadrao, listarCategorias } from './categorias';

/** Banco de teste com dono, financeiro, leitor, vendedor, os três caixas, uma conta, um cartão e as categorias. */
export async function montarCenario() {
  const { db, fechar } = await criarBancoDeTeste();
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  const dono = await carregarAcesso(db, u!.id);
  const financeiro = await carregarAcesso(
    db,
    await criarUsuario(db, dono, { nome: 'Fin Exemplo', email: 'fin@exemplo.test', papel: 'financeiro' }),
  );
  const vendedor = await carregarAcesso(
    db,
    await criarUsuario(db, dono, { nome: 'Vend Exemplo', email: 'vend@exemplo.test', papel: 'vendedor' }),
  );
  // Só Financeiro (ver). Vendedor nunca pode ter Financeiro, então o leitor parte do papel produção sem os módulos dela.
  const idLeitor = await criarUsuario(db, dono, { nome: 'Leitor Exemplo', email: 'leitor@exemplo.test', papel: 'producao' });
  await definirPermissao(db, dono, idLeitor, 'eventos', 'nenhum');
  await definirPermissao(db, dono, idLeitor, 'producao', 'nenhum');
  await definirPermissao(db, dono, idLeitor, 'financeiro', 'ver');
  const leitor = await carregarAcesso(db, idLeitor);

  await criarCaixasPadrao(db, dono);
  const caixas = await listarCaixas(db, dono);
  const pj = caixas.find((c) => c.tipo === 'operacional_pj')!.id;
  const pf = caixas.find((c) => c.tipo === 'pessoal_pf')!.id;
  const reserva = caixas.find((c) => c.tipo === 'reserva')!.id;
  const contaPj = await criarConta(db, dono, { caixaId: pj, banco: 'Banco Exemplo', apelido: 'Conta PJ', ultimosDigitos: '0001' });
  const cartaoPj = await criarCartao(db, dono, {
    caixaId: pj,
    apelido: 'Cartão PJ',
    bandeira: 'Exemplo',
    ultimosDigitos: '1111',
    diaFechamento: 3,
    diaVencimento: 10,
  });

  await garantirCategoriasPadrao(db, dono);
  const categorias = await listarCategorias(db, dono);
  const cat = (nome: string) => categorias.find((c) => c.nome === nome && c.escopo === 'pj')!.id;
  const catPf = (nome: string) => categorias.find((c) => c.nome === nome && c.escopo === 'pf')!.id;

  return {
    db: db as Db,
    fechar,
    dono: dono as Acesso,
    financeiro,
    vendedor,
    leitor,
    caixas: { pj, pf, reserva },
    contaPj,
    cartaoPj,
    cat,
    catPf,
  };
}
