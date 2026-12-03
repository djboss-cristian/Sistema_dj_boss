import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { criarBancoDeTeste } from '@djboss/db/teste';
import type { Db } from '@djboss/db';
import { assistenteRegistro, usuario } from '@djboss/db/schema';
import { carregarAcesso, criarUsuario, definirPermissao, type Acesso } from '@djboss/core';
import { criarCliente, criarEtiqueta } from '@djboss/crm';
import { lerStatusLimite, definirLimiteMaximo } from './limites';
import { interpretar, executar, type PedidoTraducao, type Tradutor } from './fluxo';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let vendedor: Acesso;
let outroVendedor: Acesso;
let bloqueado: Acesso;

const HOJE = '2026-12-03';
const EXEMPLO = 'casas do Paraná sem show há 6 meses que abrem no domingo';

/** Tradutor falso: nunca chama a IA de verdade. Guarda o que receberia. */
function tradutorFalso(saida: unknown) {
  const pedidos: PedidoTraducao[] = [];
  const t: Tradutor = async (p) => {
    pedidos.push(p);
    return { saida, tokensEntrada: 100, tokensSaida: 20 };
  };
  return { t, pedidos };
}

const vazio = { clientes: null, agenda: null, lancamentos: null, naoEntendido: [] as string[] };
const saidaExemplo = {
  ...vazio,
  assunto: 'clientes',
  clientes: { uf: 'PR', cidade: null, dia: 'dom', semShowMeses: 6, etiqueta: null, estagio: null, incompletos: null, nome: null },
};

async function usados() {
  return (await lerStatusLimite(db, HOJE))!.consultasRealizadas;
}

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
  vendedor = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Vendedora Exemplo', email: 'v1@exemplo.test', papel: 'vendedor' }));
  outroVendedor = await carregarAcesso(db, await criarUsuario(db, dono, { nome: 'Vendedor Dois', email: 'v2@exemplo.test', papel: 'vendedor' }));
  const idBloq = await criarUsuario(db, dono, { nome: 'Produção Exemplo', email: 'p@exemplo.test', papel: 'producao' });
  await definirPermissao(db, dono, idBloq, 'assistente', 'nenhum');
  bloqueado = await carregarAcesso(db, idBloq);
  await criarCliente(db, vendedor, { nome: 'Casa Exemplo Curitiba', cidade: 'Curitiba', uf: 'PR' });
  await criarCliente(db, outroVendedor, { nome: 'Bar Exemplo Londrina', cidade: 'Londrina', uf: 'PR' });
  await criarEtiqueta(db, dono, { nome: 'Litoral PR', grupo: 'regiao', cor: '#2b6a8f' });
});
afterAll(() => fechar());

describe('interpretar', () => {
  it('traduz a pergunta de exemplo nos critérios da tela de clientes, sem buscar nada', async () => {
    const { t } = tradutorFalso(saidaExemplo);
    const r = await interpretar(db, dono, EXEMPLO, t, HOJE);
    expect(r.situacao).toBe('entendida');
    if (r.situacao !== 'entendida') return;
    expect(r.assunto).toBe('clientes');
    expect(r.criterios).toEqual({ uf: 'PR', semShowMeses: 6, dia: 'dom' });
    expect(r.link).toBe('/crm?uf=PR&semShow=6&dia=dom');
    expect(r.descricao).toEqual(['Estado: PR', 'Sem show há 6 meses ou mais', 'Abre: Domingo']);
    // Antes de confirmar não há resultados.
    expect(r).not.toHaveProperty('itens');
  });

  it('envia à IA só a pergunta, a data e os nomes das opções, sem clientes', async () => {
    const { t, pedidos } = tradutorFalso(saidaExemplo);
    await interpretar(db, dono, EXEMPLO, t, HOJE);
    const p = pedidos[0]!;
    expect(Object.keys(p).sort()).toEqual(['assuntos', 'categorias', 'estagios', 'etiquetas', 'hoje', 'pergunta']);
    expect(p.pergunta).toBe(EXEMPLO);
    expect(p.hoje).toBe(HOJE);
    expect(p.etiquetas).toContain('Litoral PR');
    const texto = JSON.stringify(p);
    expect(texto).not.toMatch(/Casa Exemplo|Bar Exemplo|Curitiba|Londrina|@exemplo/);
  });

  it('vendedor não recebe categorias nem pode pedir lançamentos; a recusa não conta', async () => {
    const antes = await usados();
    const { t, pedidos } = tradutorFalso({ ...vazio, assunto: 'lancamentos', lancamentos: { de: null, ate: null, escopo: 'pj', tipo: 'despesa', categoria: null, status: 'atrasado', busca: null } });
    const r = await interpretar(db, vendedor, 'contas atrasadas', t, HOJE);
    expect(pedidos[0]!.assuntos).toEqual(['clientes', 'agenda']);
    expect(pedidos[0]!.categorias).toEqual([]);
    expect(r.situacao).toBe('sem_acesso');
    expect(await usados()).toBe(antes);
  });

  it('rejeita saída inválida da IA (UF inexistente, formato errado) sem contar', async () => {
    const antes = await usados();
    const ruim = tradutorFalso({ ...saidaExemplo, clientes: { ...saidaExemplo.clientes, uf: 'XX' } });
    await expect(interpretar(db, dono, 'casas de XX', ruim.t, HOJE)).rejects.toThrow(/UF/);
    const lixo = tradutorFalso({ qualquer: 'coisa' });
    await expect(interpretar(db, dono, 'oi', lixo.t, HOJE)).rejects.toThrow(/não entendi/i);
    expect(await usados()).toBe(antes);
  });

  it('nome de etiqueta desconhecido vai para "não entendido"; conhecido vira id', async () => {
    const { t } = tradutorFalso({ ...saidaExemplo, clientes: { ...saidaExemplo.clientes, etiqueta: 'Litoral PR', estagio: 'Inexistente' } });
    const r = await interpretar(db, dono, 'litoral', t, HOJE);
    if (r.situacao !== 'entendida' || r.assunto !== 'clientes') throw new Error('devia entender');
    expect(r.criterios.etiquetaId).toMatch(/[0-9a-f-]{36}/);
    expect(r.naoEntendido).toContain('Estágio "Inexistente"');
  });

  it('quem foi desligado pelo administrador não usa o assistente', async () => {
    const { t, pedidos } = tradutorFalso(saidaExemplo);
    await expect(interpretar(db, bloqueado, EXEMPLO, t, HOJE)).rejects.toThrow();
    expect(pedidos).toHaveLength(0);
  });

  it('registra toda pergunta, inclusive as recusadas', async () => {
    const linhas = await db.select().from(assistenteRegistro).where(eq(assistenteRegistro.usuarioId, vendedor.usuarioId));
    expect(linhas.some((l) => l.pergunta === 'contas atrasadas' && l.situacao === 'sem_acesso')).toBe(true);
  });
});

describe('executar (depois de confirmar)', () => {
  it('vendedor só vê a própria carteira, com origem e link', async () => {
    const { t } = tradutorFalso({ ...saidaExemplo, clientes: { ...saidaExemplo.clientes, dia: null, semShowMeses: null } });
    const r = await interpretar(db, vendedor, 'clientes do PR', t, HOJE);
    if (r.situacao !== 'entendida') throw new Error('devia entender');
    const res = await executar(db, vendedor, { perguntaId: r.perguntaId });
    expect(res.origem).toBe('CRM, sua carteira');
    expect(res.link).toBe('/crm?uf=PR');
    expect(res.itens.map((i) => i.titulo)).toEqual(['Casa Exemplo Curitiba']);
  });

  it('permite tirar um critério antes de buscar', async () => {
    const { t } = tradutorFalso(saidaExemplo);
    const r = await interpretar(db, dono, EXEMPLO, t, HOJE);
    if (r.situacao !== 'entendida') throw new Error('devia entender');
    const res = await executar(db, dono, { perguntaId: r.perguntaId, remover: ['dia', 'semShowMeses'] });
    expect(res.origem).toBe('CRM, todas as carteiras');
    expect(res.total).toBe(2);
  });

  it('ninguém executa a pergunta de outra pessoa', async () => {
    const { t } = tradutorFalso(saidaExemplo);
    const r = await interpretar(db, dono, EXEMPLO, t, HOJE);
    if (r.situacao !== 'entendida') throw new Error('devia entender');
    await expect(executar(db, vendedor, { perguntaId: r.perguntaId })).rejects.toThrow();
  });
});

describe('limite mensal', () => {
  it('no limite não chama a IA, registra e não conta; no mês seguinte zera', async () => {
    const usadosAgora = await usados();
    await definirLimiteMaximo(db, usadosAgora, HOJE);
    const { t, pedidos } = tradutorFalso(saidaExemplo);
    const r = await interpretar(db, dono, EXEMPLO, t, HOJE);
    expect(r.situacao).toBe('limite');
    expect(pedidos).toHaveLength(0);
    expect(await usados()).toBe(usadosAgora);

    const r2 = await interpretar(db, dono, EXEMPLO, t, '2027-01-02');
    expect(r2.situacao).toBe('entendida');
    expect((await lerStatusLimite(db, '2027-01-02'))!.consultasRealizadas).toBe(1);
  });
});
