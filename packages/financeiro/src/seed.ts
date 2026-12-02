import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq } from 'drizzle-orm';
import { schema, type Db } from '@djboss/db';
import { carregarAcesso } from '@djboss/core';
import { garantirCategoriasPadrao, listarCategorias } from './categorias';
import { garantirConfiguracaoInicial } from './configuracao';
import { criarLancamento, criarTransferencia, type NovoLancamento } from './lancamentos';
import { criarDespesaRecorrente, listarDespesasRecorrentes } from './recorrentes';
import { hojeEmSaoPaulo, somarDias } from './regras';
import { definirOrcamento } from './visoes';

/**
 * Dados FICTÍCIOS do financeiro para desenvolvimento. Roda depois do seed do banco.
 * Pode rodar várias vezes: cada lançamento tem uma chave e não é criado de novo.
 */
const url = process.env.DATABASE_URL;
const emailDono = process.env.SEED_DONO_EMAIL?.trim().toLowerCase();
if (!url || !emailDono) {
  console.error('Defina DATABASE_URL e SEED_DONO_EMAIL no .env antes do seed.');
  process.exit(1);
}

const cliente = postgres(url, { max: 1, prepare: false });
const db = drizzle(cliente, { schema }) as unknown as Db;
const { usuario, caixa, conta, cartao } = schema;

const [dono] = await db.select().from(usuario).where(eq(usuario.email, emailDono));
if (!dono) {
  console.error('Rode antes: npm run seed -w @djboss/db');
  process.exit(1);
}
const acesso = await carregarAcesso(db, dono.id);
const hoje = hojeEmSaoPaulo();

await garantirCategoriasPadrao(db, acesso);
await garantirConfiguracaoInicial(db, acesso, { hoje });

const caixas = await db.select().from(caixa);
const pj = caixas.find((c) => c.tipo === 'operacional_pj')!;
const reserva = caixas.find((c) => c.tipo === 'reserva')!;
const [contaPj] = await db.select().from(conta).where(eq(conta.caixaId, pj.id));
const [cartaoPj] = await db.select().from(cartao).where(eq(cartao.caixaId, pj.id));
const categorias = await listarCategorias(db, acesso);
const cat = (nome: string, sub?: string) => {
  const c = categorias.find((x) => x.nome === nome)!;
  return { categoriaId: c.id, subcategoriaId: sub ? (c.subcategorias.find((s) => s.nome === sub)?.id ?? null) : null };
};

const base = { caixaId: pj.id, contaId: contaPj?.id ?? null, formaPagamento: 'pix' as const };
const exemplos: (NovoLancamento & { chaveOffline: string })[] = [
  { ...base, ...cat('Shows', 'Cachê'), tipo: 'receita', descricao: 'Cachê show Rodeio Exemplo (fictício)', valorCentavos: 800000, vencimento: somarDias(hoje, 5), chaveOffline: 'seed-receita-rodeio' },
  { ...base, ...cat('Shows', 'Cachê'), tipo: 'receita', descricao: 'Cachê show Clube Exemplo (fictício)', valorCentavos: 650000, vencimento: somarDias(hoje, -10), pago: true, dataPagamento: somarDias(hoje, -10), chaveOffline: 'seed-receita-clube' },
  { ...base, ...cat('Logística', 'Combustível'), tipo: 'despesa', tipoDespesa: 'por_evento', descricao: 'Combustível ida ao show (exemplo)', valorCentavos: 42000, vencimento: somarDias(hoje, -9), pago: true, dataPagamento: somarDias(hoje, -9), chaveOffline: 'seed-combustivel' },
  { ...base, ...cat('Equipe', 'Filmmaker'), tipo: 'despesa', tipoDespesa: 'por_evento', descricao: 'Filmmaker do show (exemplo)', valorCentavos: null, vencimento: somarDias(hoje, 2), chaveOffline: 'seed-filmmaker' },
  { ...base, ...cat('Equipe', 'Marketing'), tipo: 'despesa', descricao: 'Impulsionamento de post (exemplo)', valorCentavos: 35000, vencimento: somarDias(hoje, -4), chaveOffline: 'seed-marketing' },
];
if (cartaoPj) {
  exemplos.push(
    { ...cat('Logística', 'Pedágio'), tipo: 'despesa', tipoDespesa: 'por_evento', descricao: 'Pedágio (exemplo)', valorCentavos: 8740, vencimento: somarDias(hoje, -3), caixaId: pj.id, formaPagamento: 'cartao_credito', cartaoId: cartaoPj.id, dataCompra: somarDias(hoje, -3), chaveOffline: 'seed-pedagio' },
    { ...cat('Equipe'), tipo: 'despesa', descricao: 'Caixa de som (exemplo)', valorCentavos: 360000, vencimento: somarDias(hoje, -20), caixaId: pj.id, formaPagamento: 'cartao_credito', cartaoId: cartaoPj.id, dataCompra: somarDias(hoje, -20), parcelas: 3, chaveOffline: 'seed-caixa-som' },
  );
}
for (const e of exemplos) await criarLancamento(db, acesso, e);

if (reserva) {
  await criarTransferencia(db, acesso, {
    caixaOrigemId: pj.id,
    caixaDestinoId: reserva.id,
    valorCentavos: 100000,
    data: somarDias(hoje, -1),
    formaPagamento: 'transferencia_bancaria',
    descricao: 'Reserva do mês (exemplo)',
    chaveOffline: 'seed-reserva',
  });
}

const recorrentes = await listarDespesasRecorrentes(db, acesso);
if (!recorrentes.some((r) => r.descricao === 'Parcela do imóvel (exemplo)')) {
  await criarDespesaRecorrente(
    db,
    acesso,
    { tipo: 'fixa_mensal', descricao: 'Parcela do imóvel (exemplo)', ...cat('Imóvel', 'Parcela'), caixaId: pj.id, formaPagamento: 'boleto', valorCentavos: 120000, diaVencimento: 15, inicio: hoje },
    { hoje },
  );
}

await definirOrcamento(db, acesso, cat('Logística').categoriaId, 150000);

await cliente.end();
console.log('Seed fictício do financeiro aplicado.');
