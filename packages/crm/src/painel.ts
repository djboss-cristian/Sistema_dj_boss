/** Painel do CRM: conversão por origem e tempo de resposta, da carteira de quem vê. */
import { and, eq } from 'drizzle-orm';
import { vivo, type Db } from '@djboss/db';
import { cliente, negociacao } from '@djboss/db/schema';
import { ehAdministrador, exigir, type Acesso } from '@djboss/core';
import { ORIGENS, type Origem } from './funil';

export interface LinhaOrigem {
  origem: Origem;
  texto: string;
  total: number;
  abertos: number;
  fechados: number;
  perdidos: number;
  /** Fechados ÷ (fechados + perdidos), em %. Sem nenhuma decidida: null. */
  conversaoPct: number | null;
  /** Mediana do tempo entre a chegada do lead e a primeira resposta (saída de "lead"), em horas. */
  respostaMedianaHoras: number | null;
}

function mediana(v: number[]): number | null {
  if (!v.length) return null;
  const s = [...v].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

const horas = (ms: number) => Math.round((ms / 3_600_000) * 10) / 10;

export async function painelDoCrm(db: Db, a: Acesso): Promise<{ origens: LinhaOrigem[]; respostaMedianaHoras: number | null; semResposta: number }> {
  exigir(a, 'crm', 'ver');
  const linhas = await db
    .select({ origem: negociacao.origem, etapa: negociacao.etapa, criadoEm: negociacao.criadoEm, resposta: negociacao.primeiraRespostaEm })
    .from(negociacao)
    .innerJoin(cliente, eq(cliente.id, negociacao.clienteId))
    .where(and(vivo(negociacao), ehAdministrador(a) ? undefined : eq(cliente.carteiraVendedorId, a.usuarioId)));

  const tempo = (l: (typeof linhas)[number]) => (l.resposta ? l.resposta.getTime() - l.criadoEm.getTime() : null);
  const origens = ORIGENS.map((o): LinhaOrigem => {
    const ls = linhas.filter((l) => l.origem === o.valor);
    const fechados = ls.filter((l) => l.etapa === 'fechado').length;
    const perdidos = ls.filter((l) => l.etapa === 'perdido').length;
    const m = mediana(ls.map(tempo).filter((t): t is number => t != null));
    return {
      origem: o.valor,
      texto: o.texto,
      total: ls.length,
      abertos: ls.length - fechados - perdidos,
      fechados,
      perdidos,
      conversaoPct: fechados + perdidos ? Math.round((fechados * 100) / (fechados + perdidos)) : null,
      respostaMedianaHoras: m == null ? null : horas(m),
    };
  });
  const geral = mediana(linhas.map(tempo).filter((t): t is number => t != null));
  return {
    origens,
    respostaMedianaHoras: geral == null ? null : horas(geral),
    semResposta: linhas.filter((l) => l.etapa === 'lead' && !l.resposta).length,
  };
}
