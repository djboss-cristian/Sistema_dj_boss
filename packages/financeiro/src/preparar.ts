import { eq } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { configuracao, usuario } from '@djboss/db/schema';
import { carregarAcesso } from '@djboss/core';
import { criarCaixasPadrao } from './cadastros';
import { garantirCategoriasPadrao } from './categorias';
import { garantirConfiguracaoInicial, salvarConfiguracao } from './configuracao';

/**
 * Prepara um banco de produção recém-migrado com o mínimo para o sistema abrir:
 * o dono, os três caixas, as categorias padrão e a configuração inicial (o nome do dono vai para os
 * documentos). Nenhum dado de exemplo.
 * Pode rodar de novo com o mesmo e-mail sem duplicar nada. Recusa um banco que já tem outras pessoas.
 * O login do dono é criado no Supabase (Authentication) com o mesmo e-mail.
 */
export async function prepararProducao(db: Db, dados: { nome: string; email: string; hoje?: string }): Promise<void> {
  const nome = dados.nome.trim();
  const email = dados.email.trim().toLowerCase();
  if (!nome) throw new Error('Informe o nome do dono.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Informe um e-mail válido para o dono.');

  const usuarios = await db.select({ id: usuario.id, email: usuario.email }).from(usuario);
  let donoId = usuarios.find((u) => u.email === email)?.id;
  if (usuarios.some((u) => u.email !== email)) {
    throw new Error('Este banco já tem usuários cadastrados: o preparo é só para um banco novo.');
  }
  if (!donoId) {
    const [u] = await db.insert(usuario).values({ nome, email, papel: 'dono' }).returning({ id: usuario.id });
    donoId = u!.id;
  } else {
    await db.update(usuario).set({ papel: 'dono', ativo: true }).where(eq(usuario.id, donoId));
  }

  const acesso = await carregarAcesso(db, donoId);
  await criarCaixasPadrao(db, acesso);
  await garantirCategoriasPadrao(db, acesso);
  await garantirConfiguracaoInicial(db, acesso, dados.hoje ? { hoje: dados.hoje } : {});
  // O nome do dono nos documentos; rodar de novo não troca o que ele já ajustou.
  const [nomeDocs] = await db.select().from(configuracao).where(eq(configuracao.chave, 'nome_documentos'));
  if (!nomeDocs) await salvarConfiguracao(db, acesso, 'nome_documentos', nome);
}
