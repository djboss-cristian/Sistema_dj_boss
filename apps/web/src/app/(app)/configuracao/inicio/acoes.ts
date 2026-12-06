'use server';
import { revalidatePath } from 'next/cache';
import { ehEscopo, definirInicio, definirSaldoAbertura, paraCentavos, registrarFaturaAnterior } from '@djboss/financeiro';
import { marcarParcelaRecebida, marcarSemFinanceiro } from '@djboss/eventos';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';
import { obterAcesso } from '@/lib/sessao';

const revalidar = () => revalidatePath('/', 'layout');

/** Saldo digitado: aceita zero e valor negativo ("-1.234,56"). */
function saldoEmCentavos(v: string): number {
  const limpo = v.replace(/\s/g, '');
  if (!limpo) throw new Error('Informe o saldo.');
  const negativo = limpo.startsWith('-');
  const corpo = negativo ? limpo.slice(1) : limpo;
  if (/^(R\$)?0+(,0{1,2})?$/i.test(corpo)) return 0;
  const centavos = paraCentavos(corpo);
  return negativo ? -centavos : centavos;
}

export async function definirInicioAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const escopo = texto(f, 'escopo');
    if (!ehEscopo(escopo)) throw new Error('Escolha PJ ou PF.');
    const data = texto(f, 'data');
    await definirInicio(db(), await obterAcesso(), escopo, data || null);
    revalidar();
    return data ? 'Data de início salva.' : 'Sem data: o controle vale desde sempre.';
  });
}

export async function definirSaldoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await definirSaldoAbertura(db(), await obterAcesso(), texto(f, 'contaId'), saldoEmCentavos(texto(f, 'valor')));
    revalidar();
    return 'Saldo de abertura salvo.';
  });
}

export async function marcarParcelaAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const recebida = texto(f, 'recebida') === 'sim';
    await marcarParcelaRecebida(db(), await obterAcesso(), texto(f, 'parcelaId'), recebida);
    revalidar();
    return recebida ? 'Parcela marcada como recebida.' : 'Parcela volta a ser "a receber".';
  });
}

export async function historicoAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    const ids = f.getAll('evento').map(String).filter(Boolean);
    if (!ids.length) throw new Error('Escolha ao menos um show.');
    if (texto(f, 'confirmo') !== 'sim') throw new Error('Confirme que esses shows ficam sem financeiro.');
    const n = await marcarSemFinanceiro(db(), await obterAcesso(), ids);
    revalidar();
    return n === 1 ? '1 show virou histórico.' : `${n} shows viraram histórico.`;
  });
}

export async function faturaAnteriorAcao(_: Resultado, f: FormData): Promise<Resultado> {
  return rodar(async () => {
    await registrarFaturaAnterior(db(), await obterAcesso(), texto(f, 'cartaoId'), paraCentavos(texto(f, 'valor')), texto(f, 'vencimento'));
    revalidar();
    return 'Fatura anterior ao controle salva.';
  });
}
