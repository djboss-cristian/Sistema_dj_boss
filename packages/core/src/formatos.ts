export const FUSO = 'America/Sao_Paulo';

const partes = (data: Date, opcoes: Intl.DateTimeFormatOptions) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, ...opcoes }).formatToParts(data).map((p) => [p.type, p.value]),
  ) as Record<string, string>;

/** 05/12 */
export function dataCurta(data: Date): string {
  const p = partes(data, { day: '2-digit', month: '2-digit' });
  return `${p.day}/${p.month}`;
}

/** 05/12/2026 23:00 */
export function dataHora(data: Date): string {
  const p = partes(data, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** Formato padrão de listas e cards: 05/12 - Nome do show */
export function rotuloShow(data: Date, nome: string): string {
  return `${dataCurta(data)} - ${nome}`;
}

/** CPF só com dígitos: 11 dígitos, não repetidos, com os dois verificadores corretos. */
export function cpfValido(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const verificador = (base: string) => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (base.length + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  const d1 = verificador(cpf.slice(0, 9));
  const d2 = verificador(cpf.slice(0, 9) + d1);
  return cpf[9] === String(d1) && cpf[10] === String(d2);
}

/** 12345678909 vira 123.456.789-09 */
export function formatarCpf(cpf: string): string {
  const d = cpf.replace(/\D/g, '');
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
}

/** 12345678909 vira ***.456.789-** */
export function mascararCpf(cpf: string): string {
  const d = cpf.replace(/\D/g, '');
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

/**
 * Três formas do mesmo nome: curto (primeiro nome), menu (primeiro + inicial do meio + último)
 * e completo.
 */
export function nomesDoUsuario(nomeCompleto: string): { curto: string; menu: string; completo: string } {
  const completo = nomeCompleto.trim().replace(/\s+/g, ' ');
  const partes = completo.split(' ');
  const curto = partes[0] ?? '';
  if (partes.length <= 2) return { curto, menu: completo, completo };
  const meio = partes[1]![0]!.toUpperCase();
  return { curto, menu: `${curto} ${meio}. ${partes[partes.length - 1]}`, completo };
}
