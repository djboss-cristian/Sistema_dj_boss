/**
 * Saúde do caixa: recomendações por regra, a partir dos dados do próprio app.
 * Cada caixa (PJ ou PF) é avaliado sozinho; nada é somado entre eles.
 */
import type { Db } from '@djboss/db';
import { exigir, type Acesso } from '@djboss/core';
import { lerConfiguracao } from './configuracao';
import { dre } from './dre';
import { caixasDoEscopo, type Escopo } from './escopo';
import { mesDe, somarMeses } from './regras';
import { alertasDeOrcamento, fluxoDeCaixa, resumoDoPainel, saldosPorCaixa } from './visoes';

export type Nivel = 'critico' | 'atencao' | 'bom';

export interface Recomendacao {
  chave: string;
  nivel: Nivel;
  titulo: string;
  texto: string;
  /** Link interno para resolver. */
  href?: string;
}

export interface DadosSaude {
  saldoCentavos: number;
  /** Saldo da reserva (só PJ). */
  reservaCentavos: number | null;
  /** Gasto médio mensal (custos + despesas) dos 3 últimos meses fechados. */
  gastoMedioCentavos: number;
  /** Receita e gasto de cada um dos 3 últimos meses fechados. */
  ultimosMeses: { mes: string; receitasCentavos: number; gastosCentavos: number }[];
  /** Menor saldo projetado nos próximos 3 meses e o mês em que acontece. */
  menorSaldoProjetado: { mes: string; saldoCentavos: number } | null;
  atrasadasPagar: number;
  valorAtrasadoCentavos: number;
  atrasadasReceber: number;
  itensSemValor: number;
  orcamentosEstourados: string[];
  orcamentosEmAlerta?: { nome: string; percentual: number }[];
  alertaOrcamentoPct?: number;
}

const reais = (c: number) =>
  (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

/** Regras puras (testáveis sem banco). Ordem: crítico, atenção, bom. */
export function recomendar(escopo: Escopo, d: DadosSaude): { nivel: Nivel; recomendacoes: Recomendacao[]; mesesDeFolego: number | null } {
  const alertaOrcamentoPct = d.alertaOrcamentoPct ?? 80;
  const r: Recomendacao[] = [];
  const mesesDeFolego = d.gastoMedioCentavos > 0 ? Math.floor((d.saldoCentavos * 10) / d.gastoMedioCentavos) / 10 : null;

  if (d.saldoCentavos < 0) {
    r.push({
      chave: 'saldo-negativo',
      nivel: 'critico',
      titulo: 'Saldo negativo',
      // Sem o valor: saldos só aparecem quando a pessoa pede para mostrar.
      texto: `O saldo realizado está abaixo de zero. Priorize receber o que está em aberto e adie o que não é essencial.`,
      href: '/financeiro/lancamentos?periodo=tudo&status=atrasado',
    });
  }
  if (d.menorSaldoProjetado && d.menorSaldoProjetado.saldoCentavos < 0) {
    const [a, m] = [d.menorSaldoProjetado.mes.slice(0, 4), d.menorSaldoProjetado.mes.slice(5, 7)];
    r.push({
      chave: 'projecao-negativa',
      nivel: 'critico',
      titulo: 'O caixa fica negativo na projeção',
      texto: `Em ${m}/${a} o saldo projetado fica abaixo de zero. Antecipe recebimentos ou renegocie vencimentos antes disso.`,
      href: '/financeiro/fluxo',
    });
  }
  if (d.atrasadasPagar > 0) {
    r.push({
      chave: 'contas-atrasadas',
      nivel: 'critico',
      titulo: `${d.atrasadasPagar} conta${d.atrasadasPagar > 1 ? 's' : ''} atrasada${d.atrasadasPagar > 1 ? 's' : ''}`,
      texto: `${reais(d.valorAtrasadoCentavos)} vencidos e não pagos. Atraso gera multa e juros: pague ou marque como pago se já pagou.`,
      href: '/financeiro/lancamentos?periodo=tudo&status=atrasado',
    });
  }
  if (mesesDeFolego !== null && d.saldoCentavos >= 0 && mesesDeFolego < 3) {
    r.push({
      chave: 'folego-curto',
      nivel: mesesDeFolego < 1 ? 'critico' : 'atencao',
      titulo: `Fôlego de ${mesesDeFolego.toLocaleString('pt-BR')} ${mesesDeFolego === 1 ? 'mês' : 'meses'}`,
      texto: `O saldo cobre ${mesesDeFolego.toLocaleString('pt-BR')} ${mesesDeFolego === 1 ? 'mês' : 'meses'} do gasto médio (${reais(d.gastoMedioCentavos)}/mês). O ideal é ter pelo menos 3 meses guardados.`,
    });
  }
  const fechados = d.ultimosMeses.filter((m) => m.receitasCentavos > 0 || m.gastosCentavos > 0);
  const deficit = fechados.filter((m) => m.gastosCentavos > m.receitasCentavos);
  if (fechados.length >= 2 && deficit.length >= 2) {
    r.push({
      chave: 'gasto-maior-que-receita',
      nivel: 'atencao',
      titulo: 'Gastando mais do que entra',
      texto: `Em ${deficit.length} dos últimos ${fechados.length} meses os gastos passaram das receitas. Veja no DRE quais categorias mais pesaram.`,
      href: '/financeiro/dre',
    });
  }
  if (d.orcamentosEstourados.length) {
    r.push({
      chave: 'orcamento-estourado',
      nivel: 'atencao',
      titulo: 'Orçamento estourado',
      texto: `Chegou ao limite neste mês: ${d.orcamentosEstourados.join(', ')}.`,
      href: '/financeiro/orcamento',
    });
  }
  if ((d.orcamentosEmAlerta ?? []).length) {
    r.push({
      chave: 'orcamento-alerta',
      nivel: 'atencao',
      titulo: 'Orçamento perto do limite',
      texto: d.orcamentosEmAlerta!.map((o) => `${o.nome} passou de ${alertaOrcamentoPct}% do mês`).join('. '),
      href: '/financeiro/orcamento',
    });
  }
  if (d.atrasadasReceber > 0) {
    r.push({
      chave: 'receber-atrasado',
      nivel: 'atencao',
      titulo: `${d.atrasadasReceber} recebimento${d.atrasadasReceber > 1 ? 's' : ''} atrasado${d.atrasadasReceber > 1 ? 's' : ''}`,
      texto: 'Cobre quem está devendo ou marque como recebido se o dinheiro já entrou.',
      href: '/financeiro/recebimentos',
    });
  }
  if (d.itensSemValor > 0) {
    r.push({
      chave: 'sem-valor',
      nivel: 'atencao',
      titulo: `${d.itensSemValor} despesa${d.itensSemValor > 1 ? 's' : ''} sem valor`,
      texto: 'Sem o valor, a projeção do caixa fica otimista demais. Informe quanto foi.',
      href: '/financeiro/lancamentos?periodo=tudo&status=pendente_valor',
    });
  }
  if (escopo === 'pj' && d.reservaCentavos !== null && d.gastoMedioCentavos > 0 && d.reservaCentavos < d.gastoMedioCentavos * 3) {
    r.push({
      chave: 'reserva-baixa',
      nivel: 'atencao',
      titulo: 'Reserva abaixo de 3 meses',
      texto: `A reserva empresarial cobre menos de 3 meses de gasto médio (3 meses seriam ${reais(d.gastoMedioCentavos * 3)}). Separe uma parte de cada cachê para ela.`,
    });
  }
  if (!r.length) {
    r.push({
      chave: 'tudo-certo',
      nivel: 'bom',
      titulo: 'Caixa saudável',
      texto: 'Nada atrasado, projeção positiva e gastos dentro do que entra. Continue lançando tudo para manter assim.',
    });
  }
  const peso: Record<Nivel, number> = { critico: 0, atencao: 1, bom: 2 };
  r.sort((a, b) => peso[a.nivel] - peso[b.nivel]);
  return { nivel: r[0]!.nivel, recomendacoes: r, mesesDeFolego };
}

export async function saudeDoCaixa(db: Db, acesso: Acesso, escopo: Escopo, hoje: string) {
  exigir(acesso, 'financeiro', 'ver');
  const mesAtual = mesDe(hoje);
  const saldos = await saldosPorCaixa(db, acesso, escopo);
  const saldoCentavos = saldos.reduce((s, c) => s + c.saldoCentavos, 0);
  const reserva = saldos.find((c) => c.tipo === 'reserva');

  const tresAtras = somarMeses(mesAtual, -3);
  const d = await dre(db, acesso, { escopo, de: tresAtras, ate: somarMeses(mesAtual, -1) });
  const ultimosMeses = d.meses.map((m) => ({
    mes: m.mes,
    receitasCentavos: m.receitasCentavos,
    gastosCentavos: m.custosCentavos + m.despesasCentavos,
  }));
  const gastoMedioCentavos = Math.round(ultimosMeses.reduce((s, m) => s + m.gastosCentavos, 0) / 3);

  // Projeção: soma os caixas do escopo mês a mês (só dentro do mesmo escopo).
  const caixas = await caixasDoEscopo(db, escopo);
  const projecao = new Map<string, number>();
  for (const caixaId of caixas) {
    const f = await fluxoDeCaixa(db, acesso, { caixaId, de: mesAtual, ate: somarMeses(mesAtual, 2), hoje });
    for (const m of f.meses) projecao.set(m.mes, (projecao.get(m.mes) ?? 0) + m.saldoFinal);
  }
  const menor = [...projecao.entries()].sort((a, b) => a[1] - b[1])[0];

  const alertaBp = Number((await lerConfiguracao(db, 'orcamento_alerta_bp')) ?? 8000);
  const painel = await resumoDoPainel(db, acesso, hoje, escopo);
  const todosOrcamentos = await alertasDeOrcamento(db, acesso, mesDe(hoje), escopo, alertaBp);
  const dados: DadosSaude = {
    saldoCentavos,
    reservaCentavos: escopo === 'pj' ? (reserva?.saldoCentavos ?? 0) : null,
    gastoMedioCentavos,
    ultimosMeses,
    menorSaldoProjetado: menor ? { mes: menor[0], saldoCentavos: menor[1] } : null,
    atrasadasPagar: painel.pagarAtrasadas.length,
    valorAtrasadoCentavos: painel.pagarAtrasadas.reduce((s, i) => s + i.valorCentavos, 0),
    atrasadasReceber: painel.receberAtrasadas.length,
    itensSemValor: painel.itensSemValor,
    orcamentosEstourados: painel.orcamentosAtingidos.map((o) => o.nome),
    orcamentosEmAlerta: todosOrcamentos.filter((o) => o.alerta).map((o) => ({ nome: o.nome, percentual: o.percentual })),
    alertaOrcamentoPct: Math.floor(alertaBp / 100),
  };
  return { ...recomendar(escopo, dados), dados };
}
