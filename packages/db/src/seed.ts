import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq } from 'drizzle-orm';
import * as schema from './schema';

/**
 * Dados FICTÍCIOS para desenvolvimento. Nunca rode em produção com dados reais.
 * Uso: npm run db:seed (precisa de DATABASE_URL e SEED_DONO_EMAIL no .env)
 */
const url = process.env.DATABASE_URL;
const emailDono = process.env.SEED_DONO_EMAIL?.trim().toLowerCase();
if (!url || !emailDono) {
  console.error('Defina DATABASE_URL e SEED_DONO_EMAIL no .env antes do seed.');
  process.exit(1);
}

const cliente = postgres(url, { max: 1, prepare: false });
const db = drizzle(cliente, { schema });
const { usuario, permissaoModulo, caixa, conta, cartao, cliente: tabelaCliente, pessoa, funcao } = schema;

async function garantirUsuario(nome: string, email: string, papel: 'dono' | 'financeiro' | 'vendedor' | 'producao') {
  const [existe] = await db.select().from(usuario).where(eq(usuario.email, email));
  if (existe) return existe.id;
  const [u] = await db.insert(usuario).values({ nome, email, papel }).returning({ id: usuario.id });
  return u!.id;
}

const donoId = await garantirUsuario('Dono (exemplo)', emailDono, 'dono');
const finId = await garantirUsuario('Fernanda Financeiro (fictícia)', 'financeiro@exemplo.test', 'financeiro');
const anaId = await garantirUsuario('Ana Vendas (fictícia)', 'ana.vendas@exemplo.test', 'vendedor');
const brunoId = await garantirUsuario('Bruno Vendas (fictício)', 'bruno.vendas@exemplo.test', 'vendedor');
const carlaId = await garantirUsuario('Carla Produção (fictícia)', 'carla.producao@exemplo.test', 'producao');

const padrao = [
  [finId, 'financeiro', 'editar'],
  [finId, 'relatorios', 'ver'],
  [finId, 'relatorios_financeiros', 'ver'],
  [anaId, 'crm', 'editar'],
  [anaId, 'eventos', 'ver'],
  [brunoId, 'crm', 'editar'],
  [brunoId, 'eventos', 'ver'],
  [carlaId, 'eventos', 'ver'],
  [carlaId, 'producao', 'editar'],
] as const;
for (const [usuarioId, modulo, nivel] of padrao) {
  await db.insert(permissaoModulo).values({ usuarioId, modulo, nivel, concedidoPor: donoId }).onConflictDoNothing();
}

// Função "Artista" (se não existir)
const [funcaoArtista] = await db.select().from(funcao).where(eq(funcao.nome, 'Artista'));
let funcaoArtistaId = funcaoArtista?.id;
if (!funcaoArtista) {
  const [criada] = await db.insert(funcao).values({ nome: 'Artista' }).returning({ id: funcao.id });
  funcaoArtistaId = criada?.id;
}

// Artista fictício (se não existir)
const [artistaExemplo] = await db.select().from(pessoa).where(eq(pessoa.nomeCompleto, 'João Artista Exemplo'));
if (!artistaExemplo) {
  await db.insert(pessoa).values({
    nomeCompleto: 'João Artista Exemplo',
    nomeArtistico: 'DJ João',
    funcaoId: funcaoArtistaId,
    regimeTributario: 'simples_nacional',
    documento: '12345678000199',
    percentualAgenciaBp: 2000,
    tipoPessoa: 'artista',
    criadoPor: donoId,
  });
}

const caixasExistentes = await db.select().from(caixa);
if (caixasExistentes.length === 0) {
  const [pj, pf] = await db
    .insert(caixa)
    .values([
      { nome: 'Operacional PJ', tipo: 'operacional_pj', criadoPor: donoId },
      { nome: 'Pessoal PF', tipo: 'pessoal_pf', criadoPor: donoId },
      { nome: 'Reserva empresarial', tipo: 'reserva', criadoPor: donoId },
    ])
    .returning();
  await db.insert(conta).values([
    { caixaId: pj!.id, banco: 'Banco Exemplo', apelido: 'Conta PJ (exemplo)', ultimosDigitos: '0001', criadoPor: donoId },
    { caixaId: pf!.id, banco: 'Banco Exemplo', apelido: 'Conta PF (exemplo)', ultimosDigitos: '0002', criadoPor: donoId },
  ]);
  await db.insert(cartao).values([
    { caixaId: pj!.id, apelido: 'Cartão PJ (exemplo)', bandeira: 'Exemplo', ultimosDigitos: '1111', diaFechamento: 3, diaVencimento: 10, criadoPor: donoId },
    { caixaId: pf!.id, apelido: 'Cartão PF (exemplo)', bandeira: 'Exemplo', ultimosDigitos: '2222', diaFechamento: 20, diaVencimento: 28, criadoPor: donoId },
  ]);
}

const clientesExistentes = await db.select().from(tabelaCliente);
if (clientesExistentes.length === 0) {
  await db.insert(tabelaCliente).values([
    { nome: 'Casa Noturna Exemplo (Curitiba)', carteiraVendedorId: anaId, cadastradoPor: anaId },
    { nome: 'Rodeio Exemplo (Londrina)', carteiraVendedorId: anaId, cadastradoPor: anaId },
    { nome: 'Clube Exemplo (Joinville)', carteiraVendedorId: brunoId, cadastradoPor: brunoId },
  ]);
}

await cliente.end();
console.log('Seed fictício aplicado.');
