// Telefone, WhatsApp, Waze e site: regras usadas pela Produção e pelo CRM.

const ERRO_TELEFONE = 'Telefone inválido: informe DDD + número. Ex.: (11) 98765-4321.';

/** Normaliza para 55 + DDD + número (ex.: 47997336996 vira 5547997336996). Vazio: null. */
export function normalizarTelefone(texto: string | null | undefined): string | null {
  let d = (texto ?? '').replace(/\D/g, '');
  if (!d) return null;
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  else if (d.startsWith('0')) d = d.replace(/^0+/, '');
  if (!/^[1-9]{2}\d{8,9}$/.test(d)) throw new Error(ERRO_TELEFONE);
  return `55${d}`;
}

export function formatarTelefone(t: string): string {
  const d = t.startsWith('55') ? t.slice(2) : t;
  const ddd = d.slice(0, 2);
  const n = d.slice(2);
  return n.length === 9 ? `(${ddd}) ${n.slice(0, 5)}-${n.slice(5)}` : `(${ddd}) ${n.slice(0, 4)}-${n.slice(4)}`;
}

/** Abre a conversa direta, sem texto pré-preenchido. */
export const linkWhatsApp = (telefone: string) => `https://wa.me/${telefone}`;
export const linkWaze = (endereco: string) => `https://waze.com/ul?q=${encodeURIComponent(endereco)}&navigate=yes`;

/** Site digitado sem "https://" vira link. */
export const linkSite = (site: string) => (/^https?:\/\//i.test(site) ? site : `https://${site}`);
