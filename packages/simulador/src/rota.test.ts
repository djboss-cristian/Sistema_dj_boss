import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { criarBancoDeTeste } from '@djboss/db/teste';
import { usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import { carregarAcesso, type Acesso } from '@djboss/core';
import { chaveCidade, distanciaEntreCidades, distanciaEstimadaIdaEVolta, distanciaRetaKm, limparCacheRota, separarCidade } from './rota';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@rota.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
});
afterAll(() => fechar());
beforeEach(() => limparCacheRota());

// Curitiba e Ponta Grossa ~ 100 km em linha reta.
const CURITIBA = { latMicro: -25_428_000, lonMicro: -49_273_000 };
const PONTA_GROSSA = { latMicro: -25_095_000, lonMicro: -50_163_000 };

const resposta = (lat: number, lon: number) =>
  ({ ok: true, json: async () => [{ lat: String(lat), lon: String(lon) }] }) as unknown as Response;

describe('rota do simulador', () => {
  it('separa "Curitiba/PR" em cidade e UF', () => {
    expect(separarCidade('Curitiba/PR')).toEqual({ cidade: 'Curitiba', uf: 'PR' });
    expect(separarCidade('São Paulo - SP')).toEqual({ cidade: 'São Paulo', uf: 'SP' });
    expect(separarCidade('Maringá')).toEqual({ cidade: 'Maringá', uf: null });
    expect(chaveCidade('  Maringá ', 'pr')).toBe('maringa|PR');
  });

  it('distância em linha reta e ida-e-volta são positivas e proporcionais', () => {
    const reta = distanciaRetaKm(CURITIBA, PONTA_GROSSA);
    expect(reta).toBeGreaterThan(80);
    expect(reta).toBeLessThan(130);
    expect(distanciaEstimadaIdaEVolta(CURITIBA, PONTA_GROSSA)).toBe(Math.round(reta * 1.25 * 2));
  });

  it('usa o mapa uma vez e depois o cache', async () => {
    let chamadas = 0;
    const buscar = (async () => {
      chamadas++;
      return chamadas === 1 ? resposta(-25.4284, -49.2733) : resposta(-25.095, -50.163);
    }) as unknown as typeof fetch;

    const km = await distanciaEntreCidades(db, dono, 'Curitiba/PR', 'Ponta Grossa/PR', buscar);
    expect(km).toBeGreaterThan(0);
    expect(chamadas).toBe(2);
    const km2 = await distanciaEntreCidades(db, dono, 'Curitiba/PR', 'Ponta Grossa/PR', buscar);
    expect(km2).toBe(km);
    expect(chamadas).toBe(2); // cache: não chamou de novo
  });

  it('sem mapa (erro de rede) devolve null: a tela mantém o valor digitado', async () => {
    const buscar = (async () => { throw new Error('sem rede'); }) as unknown as typeof fetch;
    expect(await distanciaEntreCidades(db, dono, 'X/PR', 'Y/PR', buscar)).toBeNull();
  });

  it('cidade não achada devolve null e fica marcada', async () => {
    const buscar = (async () => ({ ok: true, json: async () => [] }) as unknown as Response) as unknown as typeof fetch;
    expect(await distanciaEntreCidades(db, dono, 'Cidade Inexistente/ZZ', 'Outra/ZZ', buscar)).toBeNull();
  });
});
