'use server';
import { revalidatePath } from 'next/cache';
import {
  aplicarCorrecaoBalao,
  definirCorrecaoBalao,
  hojeEmSaoPaulo,
  lancarParcelasAtrasadas,
  pagarComJuros,
  paraCentavos,
  registrarAjuste,
  TIPOS_AJUSTE,
  type TipoAjuste,
} from '@djboss/financeiro';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';

const revalidarFinanceiro = () => revalidatePath('/', 'layout');
const centavosOpcional = (v: string) => (v.trim() ? paraCentavos(v) : undefined);
const mes = (v: string, rotulo: string) => {
  if (!/^\d{4}-\d{2}$/.test(v)) throw new Error(`Escolha ${rotulo}.`);
  return `${v}-01`;
};

/** "10" ou "10,5" (%) → centésimos de % (1000 ou 1050). */
function percentualEmBp(v: string): number {
  const limpo = v.replace('%', '').trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(limpo)) throw new Error('Correção: use um número como 10 ou 10,5.');
  return Math.round(Number(limpo) * 100);
}

export async function lancarAtrasadasAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const n = await lancarParcelasAtrasadas(db(), await obterAcesso(), texto(f, 'id'), {
      de: mes(texto(f, 'de'), 'o primeiro mês atrasado'),
      ate: mes(texto(f, 'ate'), 'o último mês atrasado'),
    });
    revalidarFinanceiro();
    return n ? `${n} parcela(s) atrasada(s) lançada(s) sem valor ("a levantar").` : 'Esses meses já estavam lançados. Nada mudou.';
  });
}

export async function salvarCorrecaoBalaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const forma = texto(f, 'forma');
    const valor = texto(f, 'valor');
    const correcao = !valor
      ? null
      : forma === 'valor'
        ? { forma: 'valor' as const, valor: paraCentavos(valor) }
        : { forma: 'percentual' as const, valor: percentualEmBp(valor) };
    await definirCorrecaoBalao(db(), await obterAcesso(), texto(f, 'id'), correcao);
    revalidarFinanceiro();
    return correcao ? 'Correção anual salva. Use "Aplicar no próximo ciclo" quando for a hora.' : 'Correção anual apagada.';
  });
}

export async function aplicarCorrecaoBalaoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const r = await aplicarCorrecaoBalao(db(), await obterAcesso(), texto(f, 'id'));
    revalidarFinanceiro();
    const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    return r.aplicada
      ? `Ciclo ${r.ciclo} corrigido: de ${reais(r.totalAnteriorCentavos)} para ${reais(r.novoTotalCentavos)}. As parcelas pagas não mudaram.`
      : `O ciclo ${r.ciclo} já tinha recebido a correção. Nada mudou.`;
  });
}

export async function pagarComJurosAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await pagarComJuros(db(), await obterAcesso(), texto(f, 'id'), {
      dataPagamento: texto(f, 'dataPagamento') || hojeEmSaoPaulo(),
      jurosCentavos: centavosOpcional(texto(f, 'juros')),
      multaCentavos: centavosOpcional(texto(f, 'multa')),
      descontoCentavos: centavosOpcional(texto(f, 'desconto')),
    });
    revalidarFinanceiro();
    return 'Pago. O valor da parcela ficou igual; juros, multa e desconto foram lançados à parte, em Ajustes e juros.';
  });
}

export async function registrarAjusteAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const tipo = texto(f, 'tipo');
    if (!(TIPOS_AJUSTE as readonly string[]).includes(tipo)) throw new Error('Escolha o tipo do ajuste.');
    await registrarAjuste(db(), await obterAcesso(), texto(f, 'id'), {
      tipo: tipo as TipoAjuste,
      valorCentavos: paraCentavos(texto(f, 'valor')),
      data: texto(f, 'data') || hojeEmSaoPaulo(),
    });
    revalidarFinanceiro();
    return 'Ajuste salvo. Se já havia um do mesmo tipo nesta parcela, ele foi atualizado.';
  });
}
