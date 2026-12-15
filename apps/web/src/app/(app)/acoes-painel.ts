'use server';

import { revalidatePath } from 'next/cache';
import { salvarPreferencia } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';
import {
  normalizarWidgetsPainel,
  PREF_PAINEL_WIDGETS,
  WIDGETS_PADRAO,
  type ConfigWidgetPainel,
} from './painel-widgets';

export async function salvarWidgetsPainel(widgets: ConfigWidgetPainel[]) {
  const acesso = await obterAcesso();
  await salvarPreferencia(db(), acesso.usuarioId, PREF_PAINEL_WIDGETS, normalizarWidgetsPainel(widgets));
  revalidatePath('/');
}

export async function restaurarWidgetsPainel() {
  const acesso = await obterAcesso();
  await salvarPreferencia(db(), acesso.usuarioId, PREF_PAINEL_WIDGETS, WIDGETS_PADRAO);
  revalidatePath('/');
}
