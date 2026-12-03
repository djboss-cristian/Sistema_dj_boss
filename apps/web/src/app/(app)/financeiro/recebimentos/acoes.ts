'use server';
import { revalidatePath } from 'next/cache';
import { cancelarRepasse, registrarRepasse } from '@djboss/eventos';
import { formatarReais, paraCentavos } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';

export async function registrarRepasseAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const r = await registrarRepasse(db(), await obterAcesso(), {
      quarta: texto(f, 'quarta'),
      dataRecebimento: texto(f, 'dataRecebimento'),
      valorRecebidoCentavos: paraCentavos(texto(f, 'valor')),
      contaId: texto(f, 'contaId') || null,
      eventoIds: f.getAll('eventoIds').map(String),
      observacoes: texto(f, 'observacoes') || null,
      transacaoId: texto(f, 'transacaoId') || null,
    });
    revalidatePath('/', 'layout');
    if (r.diferencaCentavos === 0) return 'Recebimento registrado. Cachês e comissões marcados como pagos.';
    const tipo = r.diferencaCentavos > 0 ? 'a mais' : 'a menos';
    return `Recebimento registrado, com diferença de ${formatarReais(Math.abs(r.diferencaCentavos))} ${tipo}. Ela fica em destaque até ser ajustada.`;
  });
}

export async function cancelarRepasseAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await cancelarRepasse(db(), await obterAcesso(), texto(f, 'id'), texto(f, 'motivo'));
    revalidatePath('/', 'layout');
    return 'Recebimento cancelado. Os cachês e comissões voltaram a previstos.';
  });
}
