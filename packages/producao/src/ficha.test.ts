import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { ficha, fichaContato } from '@djboss/db/schema';
import { mensagemDeErro } from '@djboss/db/teste';
import { AcessoNegado, carregarAcesso, criarUsuario, type Acesso } from '@djboss/core';
import { adicionarEquipe, criarEvento } from '@djboss/eventos';
import { montarCenario, SHOW_VERDE } from '../../eventos/src/teste-apoio';
import {
  abrirFicha,
  adicionarContato,
  adicionarItem,
  atualizarContato,
  listarQuadro,
  marcarItem,
  minutaDoShow,
  paraGrupo,
  pdfPorToken,
  podeVerFicha,
  registrarPdfGrupo,
  removerContato,
  removerItem,
  revogarLink,
  salvarSecao,
} from './ficha';

let c: Awaited<ReturnType<typeof montarCenario>>;
let outraProducao: Acesso;
let show: string;
let outroShow: string;

beforeAll(async () => {
  c = await montarCenario();
  outraProducao = await carregarAcesso(
    c.db,
    await criarUsuario(c.db, c.dono, { nome: 'Prod Dois', email: 'prod2@exemplo.test', papel: 'producao' }),
  );
  show = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, local: 'Arena Exemplo', vendedorId: c.vendedor.usuarioId });
  await adicionarEquipe(c.db, c.dono, show, { usuarioId: c.producao.usuarioId, funcao: 'Produção' });
  await adicionarEquipe(c.db, c.dono, show, { nome: 'Roadie Exemplo', funcao: 'Roadie' });
  outroShow = await criarEvento(c.db, c.dono, { ...SHOW_VERDE, nome: 'Outro show', data: '2027-03-13' });
});
afterAll(() => c.fechar());

const secao = (f: Awaited<ReturnType<typeof abrirFicha>>, tipo: string) => f.secoes.find((s) => s.tipo === tipo)!;
const campo = (f: Awaited<ReturnType<typeof abrirFicha>>, tipo: string, chave: string) =>
  secao(f, tipo).campos.find((x) => x.chave === chave)!;

describe('ficha do show', () => {
  it('nasce com as seções na ordem e todos os campos pendentes, já com dados do show', async () => {
    const f = await abrirFicha(c.db, c.producao, show);
    expect(f.secoes.map((s) => s.tipo)).toEqual(['contatos', 'apresentacao', 'transporte', 'hospedagem', 'tecnica', 'emergencia', 'observacoes']);
    expect(campo(f, 'apresentacao', 'local')).toMatchObject({ valor: 'Arena Exemplo', status: 'pendente' });
    expect(campo(f, 'apresentacao', 'horario_set')).toMatchObject({ valor: '22:00', status: 'pendente' });
    expect(f.pendentes).toBe(f.secoes.reduce((s, x) => s + x.campos.length, 0));
    expect(f.status).toBe('em_edicao');
    expect(f.nomeExibicao).toBe('DJ Boss');
  });

  it('abrir de novo não duplica', async () => {
    const a = await abrirFicha(c.db, c.dono, show);
    const b = await abrirFicha(c.db, c.dono, show);
    expect(a.id).toBe(b.id);
    expect((await c.db.select().from(ficha).where(eq(ficha.eventoId, show))).length).toBe(1);
  });

  it('salva a seção: valor, status, responsável e observações; "não se aplica" sai das pendências', async () => {
    const antes = (await abrirFicha(c.db, c.producao, show)).pendentes;
    await salvarSecao(c.db, c.producao, show, 'transporte', {
      campos: {
        tipo: { valor: 'van', status: 'confirmado' },
        motorista_telefone: { valor: '(11) 98765-4321', status: 'confirmado' },
        placa: { valor: '', status: 'nao_se_aplica' },
      },
      responsavelId: c.producao.usuarioId,
      observacoes: 'Saída da base às 14:00.',
    });
    const f = await abrirFicha(c.db, c.producao, show);
    expect(campo(f, 'transporte', 'motorista_telefone').valor).toBe('5511987654321');
    expect(secao(f, 'transporte')).toMatchObject({ responsavelId: c.producao.usuarioId, observacoes: 'Saída da base às 14:00.' });
    expect(f.pendentes).toBe(antes - 3);
    expect(f.alteradoPorNome).toBe('Prod Exemplo');
  });

  it('recusa telefone, horário, data e opção inválidos', async () => {
    const salvar = (campos: Record<string, { valor: string; status: 'pendente' }>, tipo: 'hospedagem' | 'apresentacao' | 'transporte') =>
      mensagemDeErro(salvarSecao(c.db, c.producao, show, tipo, { campos }));
    expect(await salvar({ telefone: { valor: '1234', status: 'pendente' } }, 'hospedagem')).toMatch(/DDD/);
    expect(await salvar({ horario_set: { valor: '25:00', status: 'pendente' } }, 'apresentacao')).toMatch(/horário/i);
    expect(await salvar({ entrada: { valor: '05/12', status: 'pendente' } }, 'hospedagem')).toMatch(/data/i);
    expect(await salvar({ tipo: { valor: 'navio', status: 'pendente' } }, 'transporte')).toMatch(/opções/i);
    expect(await salvar({ inexistente: { valor: 'x', status: 'pendente' } }, 'transporte')).toMatch(/campo/i);
  });

  it('contatos com telefone normalizado; removido não aparece e não conta', async () => {
    const id = await adicionarContato(c.db, c.producao, show, 'contatos', {
      funcao: 'Promoter',
      nome: 'Promoter Exemplo',
      telefone: '(21) 99876-5432',
      status: 'pendente',
    });
    let f = await abrirFicha(c.db, c.producao, show);
    expect(secao(f, 'contatos').contatos).toEqual([
      expect.objectContaining({ id, funcao: 'Promoter', telefone: '5521998765432', status: 'pendente' }),
    ]);
    const pendentes = f.pendentes;
    await atualizarContato(c.db, c.producao, id, { status: 'confirmado' });
    expect((await abrirFicha(c.db, c.producao, show)).pendentes).toBe(pendentes - 1);
    await removerContato(c.db, c.producao, id);
    f = await abrirFicha(c.db, c.producao, show);
    expect(secao(f, 'contatos').contatos).toEqual([]);
    const [gravado] = await c.db.select().from(fichaContato).where(eq(fichaContato.id, id));
    expect(gravado!.removido).toBe(true);
    expect(
      await mensagemDeErro(adicionarContato(c.db, c.producao, show, 'emergencia', { funcao: 'Hospital', nome: 'X', telefone: '99', status: 'pendente' })),
    ).toMatch(/DDD/);
  });

  it('checklist: marcar feito guarda quem e quando; remover só esconde', async () => {
    const id = await adicionarItem(c.db, c.producao, show, 'hospedagem', 'Confirmar reserva por e-mail');
    await marcarItem(c.db, c.producao, id, true);
    let f = await abrirFicha(c.db, c.producao, show);
    expect(secao(f, 'hospedagem').checklist[0]).toMatchObject({ texto: 'Confirmar reserva por e-mail', feito: true, feitoPorNome: 'Prod Exemplo' });
    await marcarItem(c.db, c.producao, id, false);
    await removerItem(c.db, c.producao, id);
    f = await abrirFicha(c.db, c.producao, show);
    expect(secao(f, 'hospedagem').checklist).toEqual([]);
  });

  it('o banco não deixa apagar ficha nem contato', async () => {
    expect(await mensagemDeErro(c.db.delete(ficha).where(eq(ficha.eventoId, show)))).toMatch(/não pode ser excluído/);
    expect(await mensagemDeErro(c.db.delete(fichaContato))).toMatch(/não pode ser excluído/);
  });
});

describe('quem vê e edita', () => {
  it('produção escalada vê e edita, sem cachê', async () => {
    const f = await abrirFicha(c.db, c.producao, show);
    expect(f.podeEditar).toBe(true);
    expect(f.cacheCentavos).toBeNull();
  });

  it('produção não escalada recebe acesso negado', async () => {
    await expect(abrirFicha(c.db, outraProducao, show)).rejects.toThrow(AcessoNegado);
    await expect(salvarSecao(c.db, outraProducao, show, 'transporte', { campos: {} })).rejects.toThrow(AcessoNegado);
  });

  it('vendedor vê a ficha dos shows que fechou só para consulta; não vê as de outros', async () => {
    const f = await abrirFicha(c.db, c.vendedor, show);
    expect(f.podeEditar).toBe(false);
    expect(f.cacheCentavos).toBeNull();
    expect(f.documento).toBeNull();
    await expect(salvarSecao(c.db, c.vendedor, show, 'transporte', { campos: {} })).rejects.toThrow(AcessoNegado);
    await expect(adicionarItem(c.db, c.vendedor, show, 'transporte', 'X')).rejects.toThrow(AcessoNegado);
    await expect(abrirFicha(c.db, c.vendedor2, show)).rejects.toThrow(AcessoNegado);
  });

  it('administrador e financeiro veem o cachê (versão interna)', async () => {
    expect((await abrirFicha(c.db, c.dono, show)).cacheCentavos).toBe(1000000);
    const fin = await abrirFicha(c.db, c.financeiro, show);
    expect(fin.cacheCentavos).toBe(1000000);
    expect(fin.podeEditar).toBe(false); // financeiro não tem Produção (editar)
  });

  it('podeVerFicha responde sem criar a ficha (link na página do show)', async () => {
    expect(await podeVerFicha(c.db, c.vendedor, show)).toBe(true);
    expect(await podeVerFicha(c.db, c.producao, show)).toBe(true);
    expect(await podeVerFicha(c.db, c.financeiro, outroShow)).toBe(true);
    expect(await podeVerFicha(c.db, c.vendedor2, show)).toBe(false);
    expect(await podeVerFicha(c.db, outraProducao, show)).toBe(false);
    expect(await c.db.select().from(ficha).where(eq(ficha.eventoId, outroShow))).toHaveLength(0);
  });

  it('quadro da Produção: só os shows escalados; vendedor não tem Produção', async () => {
    const quadro = await listarQuadro(c.db, c.producao, '2027-03-01');
    expect(quadro.map((q) => q.eventoId)).toEqual([show]);
    expect((await listarQuadro(c.db, c.dono, '2027-03-01')).map((q) => q.eventoId).sort()).toEqual([show, outroShow].sort());
    await expect(listarQuadro(c.db, c.vendedor, '2027-03-01')).rejects.toThrow(AcessoNegado);
  });
});

describe('versão do grupo', () => {
  it('nunca leva cachê, valores ou dados financeiros, nem para quem vê o cachê', async () => {
    const interna = await abrirFicha(c.db, c.dono, show);
    const grupo = paraGrupo(interna);
    expect('cacheCentavos' in grupo).toBe(false);
    const json = JSON.stringify(grupo);
    expect(json).not.toContain('1000000');
    expect(json).not.toMatch(/cache|comiss|repasse|R\$/i);
    expect(grupo.secoes.map((s) => s.titulo)[0]).toBe('Contatos de produção');
  });
});

describe('PDF do grupo e link', () => {
  it('marcar como pronta registra a versão e o link vale até 7 dias depois do show', async () => {
    const r = await registrarPdfGrupo(c.db, c.producao, show, 'fichas/teste-v1.pdf');
    expect(r.versao).toBe(1);
    expect(r.expiraEm.toISOString()).toBe('2027-03-14T03:00:00.000Z');
    const f = await abrirFicha(c.db, c.producao, show);
    expect(f.status).toBe('pronta');
    expect(f.documento).toMatchObject({ versao: 1, token: r.token, desatualizado: false });
    expect(await pdfPorToken(c.db, r.token, new Date('2027-03-14T02:59:00Z'))).toMatchObject({ caminho: 'fichas/teste-v1.pdf' });
    expect(await pdfPorToken(c.db, r.token, new Date('2027-03-14T03:00:00Z'))).toBeNull();
  });

  it('alterar a ficha pronta volta para "em edição" e marca o PDF como desatualizado', async () => {
    await salvarSecao(c.db, c.producao, show, 'tecnica', { campos: { camarim: { valor: 'Água e frutas', status: 'confirmado' } } });
    const f = await abrirFicha(c.db, c.producao, show);
    expect(f.status).toBe('em_edicao');
    expect(f.documento!.desatualizado).toBe(true);
  });

  it('nova versão troca o link (o anterior para de funcionar); revogar desliga o atual', async () => {
    const antes = (await abrirFicha(c.db, c.producao, show)).documento!.token;
    const r = await registrarPdfGrupo(c.db, c.producao, show, 'fichas/teste-v2.pdf');
    expect(r.versao).toBe(2);
    const agora = new Date('2027-03-01T12:00:00Z');
    expect(await pdfPorToken(c.db, antes, agora)).toBeNull();
    expect(await pdfPorToken(c.db, r.token, agora)).not.toBeNull();
    await revogarLink(c.db, c.producao, show);
    expect(await pdfPorToken(c.db, r.token, agora)).toBeNull();
    expect(await pdfPorToken(c.db, 'codigo-inexistente', agora)).toBeNull();
  });

  it('só quem edita a ficha gera o PDF', async () => {
    await expect(registrarPdfGrupo(c.db, c.vendedor, show, 'fichas/x.pdf')).rejects.toThrow(AcessoNegado);
  });
});

describe('minuta de hotel', () => {
  it('usa a hospedagem da ficha e a equipe escalada', async () => {
    await salvarSecao(c.db, c.producao, show, 'hospedagem', {
      campos: {
        hotel: { valor: 'Hotel Exemplo', status: 'confirmado' },
        entrada: { valor: '2027-03-06', status: 'confirmado' },
        saida: { valor: '2027-03-07', status: 'confirmado' },
        quartos: { valor: '1 duplo e 1 single', status: 'confirmado' },
      },
    });
    const t = await minutaDoShow(c.db, c.producao, show);
    expect(t).toContain('Pedido de reserva: Hotel Exemplo');
    expect(t).toContain('Saída (check-out): 07/03/2027');
    expect(t).toContain('- Roadie Exemplo (Roadie)');
    expect(t).toContain('- Prod Exemplo (Produção)');
    expect(t).not.toMatch(/R\$|10\.000/);
  });
});
