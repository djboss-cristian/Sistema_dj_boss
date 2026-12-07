import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { criarBancoDeTeste, mensagemDeErro } from '@djboss/db/teste';
import { evento, filtroSalvo, usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import { AcessoNegado, carregarAcesso, criarUsuario, definirPermissao, type Acesso } from '@djboss/core';
import { criarCliente, criarEtiqueta, definirEtiquetas, listarClientes } from './clientes';
import { apagarFiltro, listarFiltros, salvarFiltro } from './filtros';
import { chaveCidade, corrigirLocalizacao, distanciaKm, localizarPendentes, menosMeses } from './localizacao';
import { buscarDobras } from './dobras';
import type { Buscar } from './cnpj';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let ana: Acesso;
let bruno: Acesso;
let fin: Acesso;

const HOJE = '2027-03-01';

/** OpenStreetMap simulado: coordenadas aproximadas de cidades reais (dado público, sem cliente). */
const COORDS: Record<string, [string, string]> = {
  'Curitiba, PR': ['-25.4284', '-49.2733'],
  'Ponta Grossa, PR': ['-25.0945', '-50.1633'],
  'Londrina, PR': ['-23.3045', '-51.1696'],
  'Joinville, SC': ['-26.3045', '-48.8487'],
  'Porto Alegre, RS': ['-30.0346', '-51.2177'],
};
const chamadas: string[] = [];
const osm: Buscar = async (url) => {
  const q = new URL(url).searchParams.get('q') ?? '';
  chamadas.push(q);
  const chave = q.replace(/, Brasil$/, '');
  const c = COORDS[chave];
  return new Response(JSON.stringify(c ? [{ lat: c[0], lon: c[1] }] : []), { status: 200 });
};

let casas: Record<string, string>;
const sqlNome = (n: string) => eq(evento.nome, n);

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
  ana = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Ana Vendas', email: 'ana@exemplo.test', papel: 'vendedor' }));
  bruno = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Bruno Vendas', email: 'bruno@exemplo.test', papel: 'vendedor' }));
  const idFin = await criarUsuario(db, dono, { nome: 'Fin Exemplo', email: 'fin@exemplo.test', papel: 'financeiro' });
  await definirPermissao(db, dono, idFin, 'crm', 'ver');
  fin = await carregarAcesso(db, idFin);

  casas = {
    pg: await criarCliente(db, ana, { nome: 'Casa Ponta Grossa', cidade: 'Ponta Grossa', uf: 'PR', diasFuncionamento: ['sex', 'sab'] }),
    pgFechada: await criarCliente(db, ana, { nome: 'Casa PG só domingo', cidade: 'Ponta Grossa', uf: 'PR', diasFuncionamento: ['dom'] }),
    jlle: await criarCliente(db, ana, { nome: 'Casa Joinville', cidade: 'Joinville', uf: 'SC' }),
    lon: await criarCliente(db, ana, { nome: 'Casa Londrina', cidade: 'Londrina', uf: 'PR', diasFuncionamento: ['sab'] }),
    poa: await criarCliente(db, ana, { nome: 'Casa Porto Alegre', cidade: 'Porto Alegre', uf: 'RS', diasFuncionamento: ['sab'] }),
    recente: await criarCliente(db, ana, { nome: 'Casa PG com show recente', cidade: 'Ponta Grossa', uf: 'PR', diasFuncionamento: ['sab'] }),
    semCidade: await criarCliente(db, ana, { nome: 'Casa sem cidade achada', cidade: 'Cidadezinha Inexistente', uf: 'PR', diasFuncionamento: ['sab'] }),
    bruno: await criarCliente(db, bruno, { nome: 'Casa do Bruno em PG', cidade: 'Ponta Grossa', uf: 'PR', diasFuncionamento: ['sab'] }),
    origem: await criarCliente(db, ana, { nome: 'Casa Curitiba (show fechado)', cidade: 'Curitiba', uf: 'PR' }),
  };
  const ev = (nome: string, data: string, clienteId: string, cidade: string, uf: string, cache: number, status: 'verde' | 'amarelo' = 'verde') => ({
    nome,
    data,
    cidade,
    uf,
    clienteId,
    status,
    cacheCentavos: cache,
    prazoReserva: status === 'amarelo' ? '2027-02-01' : null,
    criadoPor: dono.usuarioId,
  });
  await db.insert(evento).values([
    // Show fechado de origem: sábado, 13/03/2027, em Curitiba.
    ev('Show Curitiba', '2027-03-13', casas.origem!, 'Curitiba', 'PR', 2_000_000),
    // Cachês de referência (shows antigos, há mais de 6 meses).
    ev('Antigo PG', '2026-05-08', casas.pg!, 'Ponta Grossa', 'PR', 1_200_000),
    ev('Antigo Joinville', '2026-04-10', casas.jlle!, 'Joinville', 'SC', 600_000),
    // Show recente: some da busca.
    ev('Recente PG', '2027-01-16', casas.recente!, 'Ponta Grossa', 'PR', 1_000_000),
  ]);
});
afterAll(() => fechar());

describe('localização das cidades (OpenStreetMap)', () => {
  it('chave sem acento e distância em linha reta em km', () => {
    expect(chaveCidade('  Maringá ', 'pr')).toBe('maringa|PR');
    expect(distanciaKm({ latMicro: -25_428_400, lonMicro: -49_273_300 }, { latMicro: -25_094_500, lonMicro: -50_163_300 })).toBe(97);
    expect(menosMeses('2027-08-31', 6)).toBe('2027-02-28');
  });

  it('busca só cidade e UF, uma vez por cidade; cidade não achada fica para correção à mão', async () => {
    const r = await localizarPendentes(db, ana, { buscar: osm, pausaMs: 0 });
    expect(r.localizadas).toBe(5);
    expect(r.naoAchadas).toEqual(['Cidadezinha Inexistente/PR']);
    expect(chamadas.every((q) => /^[^,]+, [A-Z]{2}, Brasil$/.test(q))).toBe(true);
    const antes = chamadas.length;
    await localizarPendentes(db, ana, { buscar: osm, pausaMs: 0 });
    expect(chamadas.length).toBe(antes);
  });

  it('corrigir à mão exige coordenadas válidas', async () => {
    expect(await mensagemDeErro(corrigirLocalizacao(db, ana, 'Cidadezinha Inexistente', 'PR', '200, 10'))).toMatch(/latitude/i);
    await expect(corrigirLocalizacao(db, fin, 'Cidadezinha Inexistente', 'PR', '-25.5, -49.3')).rejects.toThrow(AcessoNegado);
  });
});

describe('busca de dobra', () => {
  const opcoes = { raioKm: 300, semShowMeses: 6, hoje: HOJE, buscar: osm };

  it('lista casas da carteira dentro do raio, abertas no dia e sem show recente', async () => {
    const [showId] = await db.select({ id: evento.id }).from(evento).where(sqlNome('Show Curitiba'));
    const r = await buscarDobras(db, ana, showId!.id, opcoes);
    const nomes = r.casas.map((c) => c.nome);
    expect(nomes).toContain('Casa Ponta Grossa');
    expect(nomes).toContain('Casa Joinville'); // dias não informados: aparece marcada
    expect(nomes).not.toContain('Casa PG só domingo'); // fechada no sábado
    expect(nomes).not.toContain('Casa Porto Alegre'); // fora do raio
    expect(nomes).not.toContain('Casa PG com show recente');
    expect(nomes).not.toContain('Casa do Bruno em PG'); // outra carteira
    expect(nomes).not.toContain('Casa Curitiba (show fechado)');
    expect(r.casas.find((c) => c.nome === 'Casa Joinville')?.diasInformados).toBe(false);
    expect(r.semLocalizacao.map((c) => c.nome)).toEqual(['Casa sem cidade achada']);
    // Vendedor não vê margem: ordem pela distância.
    expect(r.casas.every((c) => c.margemBp === null && c.classe === null)).toBe(true);
    expect(r.casas.map((c) => c.distanciaKm)).toEqual([...r.casas.map((c) => c.distanciaKm)].sort((x, y) => x - y));
  });

  it('com Financeiro: ordena pela margem do simulador, com o marcador', async () => {
    const [showId] = await db.select({ id: evento.id }).from(evento).where(sqlNome('Show Curitiba'));
    const r = await buscarDobras(db, dono, showId!.id, { ...opcoes, raioKm: 200, kmPorLitro: '10', precoLitroCentavos: 600 });
    const pg = r.casas.find((c) => c.nome === 'Casa Ponta Grossa')!;
    expect(pg.cacheReferenciaCentavos).toBe(1_200_000);
    expect(pg.margemBp).not.toBeNull();
    expect(pg.classe).toBe('vale');
    const comMargem = r.casas.filter((c) => c.margemBp !== null).map((c) => c.margemBp!);
    expect(comMargem).toEqual([...comMargem].sort((x, y) => y - x));
    // Sem cachê de referência: vai para o fim, sem marcador.
    expect(r.casas.at(-1)!.margemBp === null || r.casas.every((c) => c.margemBp !== null)).toBe(true);
  });

  it('só parte de show confirmado', async () => {
    const [amarelo] = await db
      .insert(evento)
      .values({ nome: 'Reserva', data: '2027-03-20', cidade: 'Curitiba', uf: 'PR', status: 'amarelo', prazoReserva: '2027-03-10', criadoPor: dono.usuarioId })
      .returning();
    expect(await mensagemDeErro(buscarDobras(db, ana, amarelo!.id, opcoes))).toMatch(/confirmado/i);
  });
});

describe('filtros combinados e salvos', () => {
  it('"sem show há 6 meses" considera só shows confirmados do cliente; quem nunca teve show entra', async () => {
    const lista = await listarClientes(db, ana, { uf: 'PR', semShowMeses: 6, hoje: HOJE });
    const nomes = lista.map((c) => c.nome);
    expect(nomes).toContain('Casa Ponta Grossa'); // último show em maio/2026
    expect(nomes).toContain('Casa Londrina'); // nunca teve show
    expect(nomes).not.toContain('Casa PG com show recente');
    expect(nomes).not.toContain('Casa Curitiba (show fechado)'); // show marcado para março
    expect(nomes).not.toContain('Casa Joinville'); // outro estado
  });

  it('dia de funcionamento, etiqueta e estágio combinados', async () => {
    const quente = await criarEtiqueta(db, ana, { nome: 'Teste quente', grupo: 'temperatura', cor: '#cc3300' });
    const win = await criarEtiqueta(db, ana, { nome: 'Teste fechou', grupo: 'estagio', cor: '#338833' });
    await definirEtiquetas(db, ana, casas.pg!, [quente, win]);
    await definirEtiquetas(db, ana, casas.lon!, [quente]);
    const porDia = (await listarClientes(db, ana, { dia: 'sex' })).map((c) => c.nome);
    expect(porDia).toEqual(['Casa Ponta Grossa']);
    const combinado = (await listarClientes(db, ana, { etiquetaId: quente, estagioId: win })).map((c) => c.nome);
    expect(combinado).toEqual(['Casa Ponta Grossa']);
  });

  it('filtro salvo é de quem salvou e não fura a carteira', async () => {
    await salvarFiltro(db, ana, 'Paraná, sem show há 6 meses', { uf: 'PR', semShowMeses: 6 });
    expect(await mensagemDeErro(salvarFiltro(db, ana, 'Paraná, sem show há 6 meses', { uf: 'PR' }))).toMatch(/já existe/i);
    expect((await listarFiltros(db, ana)).map((f) => f.nome)).toEqual(['Paraná, sem show há 6 meses']);
    expect(await listarFiltros(db, bruno)).toEqual([]);
    const [f] = await listarFiltros(db, ana);
    // O mesmo critério, aplicado pelo Bruno, só traz a carteira dele.
    const doBruno = (await listarClientes(db, bruno, { ...f!.criterios, hoje: HOJE })).map((c) => c.nome);
    expect(doBruno).toEqual(['Casa do Bruno em PG']);
    await expect(apagarFiltro(db, bruno, f!.id)).rejects.toThrow(AcessoNegado);
    await apagarFiltro(db, ana, f!.id);
    expect(await listarFiltros(db, ana)).toEqual([]);
  });

  it('filtros de outra tela (Explorar gastos) não aparecem no CRM nem travam o nome', async () => {
    await db.insert(filtroSalvo).values({ usuarioId: ana.usuarioId, nome: 'Pix de março (exemplo)', tela: 'explorar', criterios: { de: '2027-03-01', ate: '2027-03-31', escopo: 'pj' } });
    expect(await listarFiltros(db, ana)).toEqual([]);
    const id = await salvarFiltro(db, ana, 'Pix de março (exemplo)', { uf: 'PR' });
    expect((await listarFiltros(db, ana)).map((f) => f.nome)).toEqual(['Pix de março (exemplo)']);
    const [outro] = await db.select().from(filtroSalvo).where(eq(filtroSalvo.tela, 'explorar'));
    await expect(apagarFiltro(db, ana, outro!.id)).rejects.toThrow(AcessoNegado);
    await apagarFiltro(db, ana, id);
    await db.delete(filtroSalvo).where(eq(filtroSalvo.id, outro!.id));
  });

  it('critérios inválidos são recusados', async () => {
    expect(await mensagemDeErro(salvarFiltro(db, ana, 'Ruim', { dia: 'feriado' }))).toMatch(/dia/i);
    expect(await mensagemDeErro(salvarFiltro(db, ana, ' ', { uf: 'PR' }))).toMatch(/nome/i);
  });
});
