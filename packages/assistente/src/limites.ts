import type { Db } from '@djboss/db';
import { limiteMensalAssistente, configuracao } from '@djboss/db/schema';
import { eq, sql } from 'drizzle-orm';
import { mesDe, hojeEmSaoPaulo, lerConfiguracao } from '@djboss/financeiro';

export interface StatusLimite {
  mes: string;
  consultasRealizadas: number;
  limiteMaximo: number;
  consultasRestantes: number;
  atingiuLimite: boolean;
}

/** Mês no formato AAAA-MM-01 */
function mesAtual(hoje = hojeEmSaoPaulo()): string {
  return mesDe(hoje);
}

/** Lê o limite máximo configurado (padrão 300). */
async function lerLimiteMaximo(db: Db): Promise<number> {
  try {
    const cfg = await lerConfiguracao(db, 'assistente_limite_mensal');
    const v = typeof cfg === 'number' ? cfg : (cfg && typeof cfg === 'object' && 'valor' in cfg ? Number((cfg as any).valor) : NaN);
    if (Number.isInteger(v) && v > 0) return v;
  } catch {
    // ignora erro, usa padrão
  }
  return 300;
}

/** Verifica se ainda há quota disponível e incrementa o contador. */
export async function verificarEConsumir(
  db: Db,
  acesso: { usuarioId: string; papel: string },
  hoje = hojeEmSaoPaulo()
): Promise<StatusLimite> {
  const mes = mesAtual(hoje);
  const limiteMaximo = await lerLimiteMaximo(db);

  const [registro] = await db
    .select()
    .from(limiteMensalAssistente)
    .where(eq(limiteMensalAssistente.mes, mes));

  if (!registro) {
    await db.insert(limiteMensalAssistente).values({
      mes,
      consultasRealizadas: 1,
      limiteMaximo,
    });
    return {
      mes,
      consultasRealizadas: 1,
      limiteMaximo,
      consultasRestantes: limiteMaximo - 1,
      atingiuLimite: false,
    };
  }

  if (registro.consultasRealizadas >= limiteMaximo) {
    return {
      mes,
      consultasRealizadas: registro.consultasRealizadas,
      limiteMaximo,
      consultasRestantes: 0,
      atingiuLimite: true,
    };
  }

  await db
    .update(limiteMensalAssistente)
    .set({
      consultasRealizadas: sql`${limiteMensalAssistente.consultasRealizadas} + 1`,
      limiteMaximo,
      atualizadoEm: sql`now()`,
    })
    .where(eq(limiteMensalAssistente.mes, mes));

  return {
    mes,
    consultasRealizadas: registro.consultasRealizadas + 1,
    limiteMaximo,
    consultasRestantes: limiteMaximo - registro.consultasRealizadas - 1,
    atingiuLimite: false,
  };
}

/** Estorna uma consulta consumida (usado quando política de quota em falha = estornar). */
export async function estornarQuota(db: Db, hoje = hojeEmSaoPaulo()): Promise<void> {
  const mes = mesAtual(hoje);
  await db
    .update(limiteMensalAssistente)
    .set({
      consultasRealizadas: sql`GREATEST(0, ${limiteMensalAssistente.consultasRealizadas} - 1)`,
      atualizadoEm: sql`now()`,
    })
    .where(eq(limiteMensalAssistente.mes, mes));
}

/** Lê a política de quota em falha da configuração. */
export async function lerPoliticaQuotaEmFalha(db: Db): Promise<'consumir' | 'estornar'> {
  try {
    const cfg = await lerConfiguracao(db, 'assistente_quota_em_falha');
    if (cfg === 'estornar') return 'estornar';
  } catch {
    // ignora
  }
  return 'consumir';
}

/** Lê o status atual do limite sem consumir. */
export async function lerStatusLimite(
  db: Db,
  hoje = hojeEmSaoPaulo()
): Promise<StatusLimite | null> {
  const mes = mesAtual(hoje);
  const limiteMaximo = await lerLimiteMaximo(db);
  const [registro] = await db
    .select()
    .from(limiteMensalAssistente)
    .where(eq(limiteMensalAssistente.mes, mes));

  if (!registro) {
    return { mes, consultasRealizadas: 0, limiteMaximo, consultasRestantes: limiteMaximo, atingiuLimite: false };
  }

  return {
    mes,
    consultasRealizadas: registro.consultasRealizadas,
    limiteMaximo,
    consultasRestantes: Math.max(0, limiteMaximo - registro.consultasRealizadas),
    atingiuLimite: registro.consultasRealizadas >= limiteMaximo,
  };
}

/** Administrador pode alterar o limite mensal (atualiza Configuração + mês atual). */
export async function definirLimiteMaximo(
  db: Db,
  limiteMaximo: number,
  hoje = hojeEmSaoPaulo()
): Promise<void> {
  if (!Number.isInteger(limiteMaximo) || limiteMaximo < 1) throw new Error('Limite inválido.');
  const mes = mesAtual(hoje);

  // Atualiza a configuração
  await db
    .insert(configuracao)
    .values({ chave: 'assistente_limite_mensal', valor: limiteMaximo, status: 'preenchido' })
    .onConflictDoUpdate({
      target: configuracao.chave,
      set: { valor: limiteMaximo, status: 'preenchido', atualizadoEm: sql`now()` },
    });

  // Atualiza o mês atual
  await db
    .insert(limiteMensalAssistente)
    .values({ mes, consultasRealizadas: 0, limiteMaximo })
    .onConflictDoUpdate({
      target: limiteMensalAssistente.mes,
      set: { limiteMaximo, atualizadoEm: sql`now()` },
    });
}
