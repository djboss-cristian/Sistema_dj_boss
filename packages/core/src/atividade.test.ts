import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste } from '@djboss/db/teste';
import { caixa, usuario } from '@djboss/db/schema';
import type { Db } from '@djboss/db';
import {
  AcessoNegado,
  aparelhoRevogado,
  carregarAcesso,
  criarUsuario,
  decidirAparelho,
  desconectarAparelho,
  executarComo,
  listarAparelhos,
  listarAtividade,
  registrarAparelho,
  type Acesso,
} from './index';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let ana: Acesso;
let anaId: string;

const amanha = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const ontem = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
  anaId = await criarUsuario(db, dono, { nome: 'Ana', email: 'ana@exemplo.test', papel: 'vendedor' });
  ana = await carregarAcesso(db, anaId);
  await executarComo(db, dono.usuarioId, (tx) => tx.insert(caixa).values({ nome: 'Caixa do dono', tipo: 'operacional_pj' }));
  await executarComo(db, anaId, (tx) => tx.insert(caixa).values({ nome: 'Caixa da Ana', tipo: 'pessoal_pf' }));
});
afterAll(() => fechar());

describe('atividade', () => {
  const filtro = { de: ontem, ate: amanha, pagina: 0 };

  it('recusa usuário comum', async () => {
    await expect(listarAtividade(db, ana, filtro)).rejects.toBeInstanceOf(AcessoNegado);
    await expect(listarAparelhos(db, ana, anaId)).rejects.toBeInstanceOf(AcessoNegado);
    await expect(desconectarAparelho(db, ana, anaId)).rejects.toBeInstanceOf(AcessoNegado);
  });

  it('filtra por pessoa e traduz a ação e o assunto', async () => {
    const tudo = await listarAtividade(db, dono, filtro);
    expect(tudo.itens.some((i) => i.quem === 'Dono Exemplo' && i.acao === 'criou' && i.oQue === 'Caixa')).toBe(true);
    const so = await listarAtividade(db, dono, { ...filtro, usuarioId: anaId });
    expect(so.itens.length).toBeGreaterThan(0);
    expect(so.itens.every((i) => i.quem === 'Ana')).toBe(true);
  });

  it('filtra por área e por período', async () => {
    const acessos = await listarAtividade(db, dono, { ...filtro, area: 'acessos' });
    expect(acessos.itens.every((i) => i.oQue !== 'Caixa')).toBe(true);
    const financeiro = await listarAtividade(db, dono, { ...filtro, area: 'financeiro', usuarioId: anaId });
    expect(financeiro.itens.every((i) => i.oQue === 'Caixa')).toBe(true);
    expect(financeiro.itens.length).toBe(1);
    const antigo = await listarAtividade(db, dono, { de: '2000-01-01', ate: '2000-01-02', pagina: 0 });
    expect(antigo.itens).toHaveLength(0);
  });

  it('pagina de 50 em 50', async () => {
    await executarComo(db, dono.usuarioId, async (tx) => {
      for (let i = 0; i < 55; i++) await tx.insert(caixa).values({ nome: `Caixa ${i}`, tipo: 'operacional_pj' });
    });
    const p0 = await listarAtividade(db, dono, { ...filtro, area: 'financeiro', usuarioId: dono.usuarioId });
    expect(p0.itens).toHaveLength(50);
    expect(p0.temMais).toBe(true);
    const p1 = await listarAtividade(db, dono, { ...filtro, area: 'financeiro', usuarioId: dono.usuarioId, pagina: 1 });
    expect(p1.itens).toHaveLength(6);
    expect(p1.temMais).toBe(false);
  });

  it('mostra a entrada de aparelhos como "entrou"', async () => {
    await registrarAparelho(db, anaId, 'ap-entrada', 'Chrome no Windows');
    const r = await listarAtividade(db, dono, { ...filtro, usuarioId: anaId, area: 'acessos' });
    expect(r.itens.some((i) => i.acao === 'entrou' && i.quem === 'Ana')).toBe(true);
  });
});

describe('aparelhos', () => {
  it('desconectar revoga e o mesmo identificador não volta', async () => {
    await registrarAparelho(db, anaId, 'ap-1', 'Chrome no Windows');
    expect(await aparelhoRevogado(db, anaId, 'ap-1')).toBe(false);
    const lista = await listarAparelhos(db, dono, anaId);
    const ap = lista.find((a) => a.descricao === 'Chrome no Windows')!;
    expect(ap.revogadoEm).toBeNull();

    await desconectarAparelho(db, dono, ap.id);
    expect(await aparelhoRevogado(db, anaId, 'ap-1')).toBe(true);

    await registrarAparelho(db, anaId, 'ap-1', 'Chrome no Windows');
    expect(await aparelhoRevogado(db, anaId, 'ap-1')).toBe(true);
    expect(await aparelhoRevogado(db, anaId, 'outro')).toBe(false);
  });

  it('identificador desconhecido ou vazio não é revogado', async () => {
    expect(await aparelhoRevogado(db, anaId, '')).toBe(false);
  });
});

describe('decisão sobre o aparelho da sessão', () => {
  it('sem identificador é desconhecido; revogado encerra; o resto segue', () => {
    expect(decidirAparelho(undefined, false)).toBe('desconhecido');
    expect(decidirAparelho('', false)).toBe('desconhecido');
    expect(decidirAparelho('ap', true)).toBe('revogado');
    expect(decidirAparelho('ap', false)).toBe('ok');
  });
});
