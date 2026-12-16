export type WidgetPainelId =
  | 'resumo_semana'
  | 'financeiro'
  | 'metas'
  | 'proximos_shows'
  | 'reservas'
  | 'crm_alertas'
  | 'pos_venda'
  | 'assistente_cta'
  | 'config_pendencias'
  | 'seguranca';

export type ConfigWidgetPainel = { id: WidgetPainelId; oculto: boolean };

export const PREF_PAINEL_WIDGETS = 'painel.widgets.v1';

export const WIDGETS_PADRAO: ConfigWidgetPainel[] = [
  { id: 'resumo_semana', oculto: false },
  { id: 'financeiro', oculto: false },
  { id: 'metas', oculto: false },
  { id: 'proximos_shows', oculto: false },
  { id: 'reservas', oculto: false },
  { id: 'crm_alertas', oculto: false },
  { id: 'pos_venda', oculto: false },
  { id: 'assistente_cta', oculto: false },
  { id: 'config_pendencias', oculto: false },
  { id: 'seguranca', oculto: false },
];

const IDS = new Set(WIDGETS_PADRAO.map((w) => w.id));

export function normalizarWidgetsPainel(valor: unknown): ConfigWidgetPainel[] {
  const lista = Array.isArray(valor) ? valor : [];
  const vistos = new Set<WidgetPainelId>();
  const saida: ConfigWidgetPainel[] = [];
  for (const item of lista) {
    const id = (item as { id?: unknown })?.id;
    if (typeof id !== 'string' || !IDS.has(id as WidgetPainelId) || vistos.has(id as WidgetPainelId)) continue;
    vistos.add(id as WidgetPainelId);
    saida.push({ id: id as WidgetPainelId, oculto: Boolean((item as { oculto?: unknown }).oculto) });
  }
  for (const w of WIDGETS_PADRAO) {
    if (!vistos.has(w.id)) saida.push({ ...w });
  }
  return saida;
}
