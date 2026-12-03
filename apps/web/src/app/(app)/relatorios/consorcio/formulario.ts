import { paraCentavos } from '@djboss/financeiro';
import type { ParametrosConsorcio, SimulacaoSalva } from '@djboss/relatorios';

type Fonte = { get(nome: string): unknown };
const ler = (f: Fonte, nome: string) => String(f.get(nome) ?? '').trim();

/** "15" ou "0,05" em número; vazio vira 0. */
function percentual(texto: string, rotulo: string): number {
  if (!texto) return 0;
  const limpo = texto.replace('%', '').trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(limpo)) throw new Error(`${rotulo}: use um número como 15 ou 0,05.`);
  return Number(limpo);
}

export const CAMPOS = ['carta', 'prazo', 'adm', 'reserva', 'seguro', 'reajuste', 'lance', 'juros', 'rendimento'] as const;

/** Lê os dados do simulador (do formulário ou do endereço da página). */
export function parametrosDoFormulario(f: Fonte): ParametrosConsorcio {
  const prazo = Number(ler(f, 'prazo'));
  const lance = ler(f, 'lance');
  return {
    cartaCentavos: paraCentavos(ler(f, 'carta')),
    prazoMeses: Number.isInteger(prazo) ? prazo : NaN,
    taxaAdministracao: percentual(ler(f, 'adm'), 'Taxa de administração'),
    fundoReserva: percentual(ler(f, 'reserva'), 'Fundo de reserva'),
    seguroMensal: percentual(ler(f, 'seguro'), 'Seguro'),
    reajusteAnual: percentual(ler(f, 'reajuste'), 'Reajuste anual'),
    lanceCentavos: lance ? paraCentavos(lance) : 0,
    jurosFinanciamentoMensal: percentual(ler(f, 'juros'), 'Juros do financiamento'),
    rendimentoReservaMensal: percentual(ler(f, 'rendimento'), 'Rendimento da Reserva'),
  };
}

const reais = (c: number) => (c / 100).toFixed(2).replace('.', ',');
const pct = (n: number) => String(n).replace('.', ',');

/** Endereço que reabre uma simulação salva. */
export function enderecoDaSimulacao(s: SimulacaoSalva): string {
  const p = s.parametros;
  const q = new URLSearchParams({
    carta: reais(p.cartaCentavos),
    prazo: String(p.prazoMeses),
    adm: pct(p.taxaAdministracao),
    reserva: pct(p.fundoReserva),
    seguro: pct(p.seguroMensal),
    reajuste: pct(p.reajusteAnual),
    lance: p.lanceCentavos ? reais(p.lanceCentavos) : '',
    juros: pct(p.jurosFinanciamentoMensal),
    rendimento: pct(p.rendimentoReservaMensal),
  });
  return `/relatorios/consorcio?${q}`;
}
