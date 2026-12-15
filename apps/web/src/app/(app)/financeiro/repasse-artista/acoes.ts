'use server';
import { revalidatePath } from 'next/cache';
import { registrarRepasseArtista, paraCentavos } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { rodarFinanceiro, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';

export async function registrarRepasseArtistaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodarFinanceiro('editar', async () => {
    const acesso = await obterAcesso();
    await registrarRepasseArtista(db(), acesso, {
      artistaId: texto(f, 'artistaId'),
      valorCentavos: paraCentavos(texto(f, 'valor')),
      descricao: texto(f, 'descricao') || undefined,
      competencia: texto(f, 'competencia') || undefined,
      vencimento: texto(f, 'vencimento') || undefined,
      contaId: texto(f, 'contaId') || null,
    });
    revalidatePath('/', 'layout');
    return 'Repasse registrado.';
  });
}
