import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { criarBancoDeTeste } from '@djboss/db/teste';
import { dispositivo, usuario } from '@djboss/db/schema';
import { eq } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import {
  AcessoNegado,
  agoraEmSaoPaulo,
  CONFIG_INATIVIDADE_PADRAO,
  OPCOES_INATIVIDADE,
  carregarAcesso,
  criarUsuario,
  desconectarOutrosAparelhos,
  destinoDaTelaInicial,
  emSilencio,
  lerMinhasPreferencias,
  limiteDeInatividade,
  opcoesDeInatividade,
  registrarAparelho,
  salvarMinhaPreferencia,
  tipoDoAviso,
  type Acesso,
} from './index';

let db: Db;
let fechar: () => Promise<void>;
let dono: Acesso;
let ana: Acesso;

beforeAll(async () => {
  ({ db, fechar } = await criarBancoDeTeste());
  const [u] = await db.insert(usuario).values({ nome: 'Dono Exemplo', email: 'dono@exemplo.test', papel: 'dono' }).returning();
  dono = await carregarAcesso(db, u!.id);
  const anaId = await criarUsuario(db, dono, { nome: 'Ana Exemplo', email: 'ana@exemplo.test', papel: 'producao' });
  ana = await carregarAcesso(db, anaId);
});
afterAll(() => fechar());

describe('limite de inatividade', () => {
  it('administrador chega a 480 e os demais a 120', () => {
    expect(limiteDeInatividade(dono, CONFIG_INATIVIDADE_PADRAO)).toBe(480);
    expect(limiteDeInatividade(ana, CONFIG_INATIVIDADE_PADRAO)).toBe(120);
    expect(opcoesDeInatividade(ana, CONFIG_INATIVIDADE_PADRAO)).toEqual([15, 30, 60, 120]);
    expect(opcoesDeInatividade(dono, CONFIG_INATIVIDADE_PADRAO)).toEqual([...OPCOES_INATIVIDADE]);
  });
  it('respeita a configuração da empresa', () => {
    expect(limiteDeInatividade(ana, { maxOutros: 60, maxAdmin: 120 })).toBe(60);
    expect(opcoesDeInatividade(dono, { maxOutros: 60, maxAdmin: 120 })).toEqual([15, 30, 60, 120]);
  });
});

describe('emSilencio', () => {
  it('atravessa a meia-noite', () => {
    expect(emSilencio('23:30', '22:00', '07:00')).toBe(true);
    expect(emSilencio('03:00', '22:00', '07:00')).toBe(true);
    expect(emSilencio('12:00', '22:00', '07:00')).toBe(false);
    expect(emSilencio('07:00', '22:00', '07:00')).toBe(false);
    expect(emSilencio('22:00', '22:00', '07:00')).toBe(true);
  });
  it('janela no mesmo dia e janela vazia', () => {
    expect(emSilencio('13:30', '13:00', '14:00')).toBe(true);
    expect(emSilencio('15:00', '13:00', '14:00')).toBe(false);
    expect(emSilencio('10:00', '08:00', '08:00')).toBe(false);
  });
});

describe('preferências da pessoa', () => {
  it('sem nada salvo, devolve os padrões', async () => {
    const p = await lerMinhasPreferencias(db, ana, { minutosPadrao: 30 });
    expect(p).toMatchObject({
      minutos_inatividade: 30,
      tela_inicial: 'painel',
      escopo_inicial: 'pj',
      ocultar_saldos: true,
      agenda_vista: 'calendario',
      tamanho_texto: 'normal',
      densidade: 'confortavel',
    });
    expect(p.avisos.canais).toEqual(['push']);
  });

  it('outra pessoa não salva 480; o administrador salva', async () => {
    await expect(salvarMinhaPreferencia(db, ana, 'minutos_inatividade', 480)).rejects.toThrow(/no máximo 120/);
    await salvarMinhaPreferencia(db, dono, 'minutos_inatividade', 480);
    expect((await lerMinhasPreferencias(db, dono)).minutos_inatividade).toBe(480);
    await salvarMinhaPreferencia(db, ana, 'minutos_inatividade', 60);
    expect((await lerMinhasPreferencias(db, ana)).minutos_inatividade).toBe(60);
  });

  it('cada pessoa lê só as suas', async () => {
    expect((await lerMinhasPreferencias(db, ana)).minutos_inatividade).toBe(60);
    expect((await lerMinhasPreferencias(db, dono)).minutos_inatividade).toBe(480);
  });

  it('se o limite cair depois, a leitura respeita o novo limite', async () => {
    const p = await lerMinhasPreferencias(db, dono, { cfg: { maxOutros: 60, maxAdmin: 120 } });
    expect(p.minutos_inatividade).toBe(120);
  });

  it('recusa valores inválidos e chaves desconhecidas', async () => {
    await expect(salvarMinhaPreferencia(db, ana, 'minutos_inatividade', 45)).rejects.toThrow();
    await expect(salvarMinhaPreferencia(db, ana, 'tela_inicial', 'outra')).rejects.toThrow();
    await expect(salvarMinhaPreferencia(db, ana, 'inexistente', 1)).rejects.toThrow(/desconhecida/i);
    await expect(salvarMinhaPreferencia(db, ana, 'avisos', { tipos: [], canais: ['sms'], silencioDe: '22:00', silencioAte: '07:00' })).rejects.toThrow();
    await expect(salvarMinhaPreferencia(db, ana, 'avisos', { tipos: [], canais: ['push'], silencioDe: '25:00', silencioAte: '07:00' })).rejects.toThrow();
  });

  it('salva e lê as demais preferências', async () => {
    await salvarMinhaPreferencia(db, ana, 'tela_inicial', 'eventos');
    await salvarMinhaPreferencia(db, ana, 'ocultar_saldos', false);
    await salvarMinhaPreferencia(db, ana, 'avisos', { tipos: ['contas'], canais: ['push', 'email'], silencioDe: '21:00', silencioAte: '06:30' });
    const p = await lerMinhasPreferencias(db, ana);
    expect(p).toMatchObject({ tela_inicial: 'eventos', ocultar_saldos: false });
    expect(p.avisos).toEqual({ tipos: ['contas'], canais: ['push', 'email'], silencioDe: '21:00', silencioAte: '06:30' });
  });

  it('pessoa desligada não salva', async () => {
    await expect(salvarMinhaPreferencia(db, { ...ana, ativo: false }, 'densidade', 'compacta')).rejects.toBeInstanceOf(AcessoNegado);
  });
});

describe('agoraEmSaoPaulo', () => {
  it('meia-noite é 00:xx, nunca 24:xx (o silêncio atravessa a meia-noite)', () => {
    expect(agoraEmSaoPaulo(new Date('2027-01-10T03:30:00Z'))).toBe('00:30');
    expect(agoraEmSaoPaulo(new Date('2027-01-10T02:59:00Z'))).toBe('23:59');
    expect(agoraEmSaoPaulo(new Date('2027-01-10T15:05:00Z'))).toBe('12:05');
  });
  it('pede o ciclo 00–23 explicitamente (hourCycle h23), sem depender do padrão do idioma', () => {
    const original = Intl.DateTimeFormat;
    const opcoes: Intl.DateTimeFormatOptions[] = [];
    const espiao = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (loc?: string, o?: Intl.DateTimeFormatOptions) {
      opcoes.push(o ?? {});
      return new original(loc, o);
    } as unknown as typeof Intl.DateTimeFormat);
    try {
      agoraEmSaoPaulo(new Date('2027-01-10T03:30:00Z'));
    } finally {
      espiao.mockRestore();
    }
    expect(opcoes[0]).toMatchObject({ hourCycle: 'h23' });
    expect(opcoes[0]).not.toHaveProperty('hour12');
  });
});

describe('tela inicial', () => {
  it('Painel não redireciona; Agenda e Financeiro levam à tela escolhida', () => {
    expect(destinoDaTelaInicial(dono, 'painel')).toBeNull();
    expect(destinoDaTelaInicial(dono, 'eventos')).toBe('/eventos');
    expect(destinoDaTelaInicial(dono, 'financeiro')).toBe('/financeiro');
  });
  it('tela sem permissão fica no Painel (nunca leva a uma tela bloqueada)', () => {
    expect(destinoDaTelaInicial(ana, 'financeiro')).toBeNull();
    const semAgenda = { ...ana, niveis: { ...ana.niveis, eventos: 'nenhum' as const, financeiro: 'nenhum' as const } };
    expect(destinoDaTelaInicial(semAgenda, 'eventos')).toBeNull();
  });
});

describe('tipoDoAviso', () => {
  it('classifica pela chave', () => {
    expect(tipoDoAviso('resumo-semanal:2032-03-08')).toBe('resumo');
    expect(tipoDoAviso('revisao-permissoes:2032-04')).toBe('acessos');
    expect(tipoDoAviso('2032-03-08:atrasadas:pj')).toBe('contas');
  });
});

describe('sair dos outros aparelhos', () => {
  it('revoga os outros e mantém o atual; não mexe nos de outra pessoa', async () => {
    await registrarAparelho(db, ana.usuarioId, 'atual', 'Chrome no Windows');
    await registrarAparelho(db, ana.usuarioId, 'celular', 'Safari no iPhone/iPad');
    await registrarAparelho(db, ana.usuarioId, 'antigo', 'Firefox no Linux');
    await registrarAparelho(db, dono.usuarioId, 'do-dono', 'Chrome no Mac');
    const n = await desconectarOutrosAparelhos(db, ana, 'atual');
    expect(n).toBe(2);
    const linhas = await db.select().from(dispositivo);
    const rev = (usuarioId: string, id: string) => linhas.find((l) => l.usuarioId === usuarioId && l.identificador === id)!.revogadoEm;
    expect(rev(ana.usuarioId, 'atual')).toBeNull();
    expect(rev(ana.usuarioId, 'celular')).not.toBeNull();
    expect(rev(ana.usuarioId, 'antigo')).not.toBeNull();
    expect(rev(dono.usuarioId, 'do-dono')).toBeNull();
    expect(await desconectarOutrosAparelhos(db, ana, 'atual')).toBe(0);
  });

  it('sem identificar o aparelho atual, recusa (senão derrubaria este também)', async () => {
    await expect(desconectarOutrosAparelhos(db, ana, '')).rejects.toThrow();
    const [a] = await db.select().from(dispositivo).where(eq(dispositivo.identificador, 'atual'));
    expect(a!.revogadoEm).toBeNull();
  });
});
