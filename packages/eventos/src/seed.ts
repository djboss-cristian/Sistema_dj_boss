import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, like } from 'drizzle-orm';
import { schema, type Db } from '@djboss/db';
import { carregarAcesso } from '@djboss/core';
import { hojeEmSaoPaulo, somarDias } from '@djboss/financeiro';
import { adicionarDeslocamento, adicionarEquipe, criarEvento, type NovoEvento } from './eventos';

/**
 * Shows FICTÍCIOS para desenvolvimento (roda depois dos seeds do banco e do financeiro).
 * Pode rodar várias vezes: shows com o mesmo nome não são criados de novo.
 */
const url = process.env.DATABASE_URL;
const emailDono = process.env.SEED_DONO_EMAIL?.trim().toLowerCase();
if (!url || !emailDono) {
  console.error('Defina DATABASE_URL e SEED_DONO_EMAIL no .env antes do seed.');
  process.exit(1);
}

const cliente = postgres(url, { max: 1, prepare: false });
const db = drizzle(cliente, { schema }) as unknown as Db;
const { usuario, evento } = schema;

const [dono] = await db.select().from(usuario).where(eq(usuario.email, emailDono));
if (!dono) {
  console.error('Rode antes: npm run seed -w @djboss/db');
  process.exit(1);
}
const acesso = await carregarAcesso(db, dono.id);
const hoje = hojeEmSaoPaulo();
const existentes = new Set((await db.select({ nome: evento.nome }).from(evento).where(like(evento.nome, '%(exemplo)'))).map((e) => e.nome));

const base = { cidade: 'Cidade Exemplo', uf: 'SP', contratante: 'Contratante Fictício' };
const shows: (NovoEvento & { equipe?: boolean; deslocamento?: [string, string] })[] = [
  // Já passou: a quarta do repasse ficou para trás (alerta de repasse sem correspondência).
  { ...base, nome: 'Festa do Peão (exemplo)', data: somarDias(hoje, -12), inicio: '23:00', fim: '01:00', status: 'verde', cacheCentavos: 1500000 },
  // Dobra no mesmo dia, sem conflito.
  { ...base, nome: 'Rodeio da Serra (exemplo)', data: somarDias(hoje, 3), inicio: '20:00', fim: '22:00', local: 'Arena Exemplo', status: 'verde', cacheCentavos: 1200000, equipe: true, deslocamento: ['14:00', '18:30'] },
  { ...base, nome: 'Clube do Laço (exemplo)', data: somarDias(hoje, 3), inicio: '23:30', fim: '01:30', cidade: 'Vila Exemplo', status: 'verde', cacheCentavos: 800000 },
  // Reserva com prazo vencendo.
  { ...base, nome: 'Expo Agro (exemplo)', data: somarDias(hoje, 20), inicio: '22:00', status: 'amarelo', prazoReserva: somarDias(hoje, 2), cacheCentavos: 1000000 },
  { ...base, nome: 'Aniversário da Cidade (exemplo)', data: somarDias(hoje, 34), status: 'amarelo', prazoReserva: somarDias(hoje, 15) },
  { ...base, nome: 'Baile do Haras (exemplo)', data: somarDias(hoje, 27), inicio: '21:00', fim: '23:00', status: 'verde', cacheCentavos: 950000 },
];

let criados = 0;
for (const { equipe, deslocamento, ...s } of shows) {
  if (existentes.has(s.nome)) continue;
  const id = await criarEvento(db, acesso, s);
  if (equipe) {
    await adicionarEquipe(db, acesso, id, { nome: 'Roadie Exemplo', funcao: 'Roadie' });
    await adicionarEquipe(db, acesso, id, { nome: 'Filmmaker Exemplo', funcao: 'Filmmaker' });
  }
  if (deslocamento) {
    await adicionarDeslocamento(db, acesso, id, {
      tipo: 'van',
      origem: 'Base (exemplo)',
      destino: s.cidade,
      saida: `${s.data} ${deslocamento[0]}`,
      chegada: `${s.data} ${deslocamento[1]}`,
    });
  }
  criados++;
}

await cliente.end();
console.log(`Seed fictício de eventos aplicado (${criados} shows novos).`);
