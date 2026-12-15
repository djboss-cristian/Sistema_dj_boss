/**
 * Simulador de show (simulador.md): regras puras. Dinheiro em centavos inteiros; percentuais em pontos-base.
 * Hospedagem não existe aqui: o contratante paga.
 */
import { z } from 'zod';
import { calcularMargem, classificarMargem, COMISSAO_PADRAO_BP, comissaoCentavos, comissaoDoShow, ratear, type ClasseMargem } from '@djboss/eventos';
import { calcularImposto, type RegimeTributario } from '@djboss/financeiro';

export const TRANSPORTES = [
  { valor: 'carro', texto: 'Carro' },
  { valor: 'aereo', texto: 'Aéreo' },
  { valor: 'onibus', texto: 'Ônibus' },
] as const;
export type Transporte = (typeof TRANSPORTES)[number]['valor'];

/** "9,5" km/l em décimos (95). Aceita uma casa decimal. */
export function kmPorLitroEmDecimos(texto: string): number {
  const t = texto.trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d)?$/.test(t)) throw new Error('Consumo inválido: use, por exemplo, 9,5 (km por litro).');
  const v = Math.round(Number(t) * 10);
  if (v < 10 || v > 500) throw new Error('Consumo: de 1 a 50 km por litro.');
  return v;
}

const data = (rotulo: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, `${rotulo}: data inválida.`);
const dataOpcional = z
  .string()
  .nullish()
  .transform((v) => v || null)
  .refine((v) => v == null || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Data inválida.');
const textoCurto = (rotulo: string, max = 120) => z.string().trim().min(1, `Informe ${rotulo}.`).max(max, `${rotulo}: no máximo ${max} caracteres.`);
const opcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);
const centavosPositivo = (rotulo: string) => z.number().int(`${rotulo}: valor inválido.`).positive(`${rotulo}: valor maior que zero.`);
const centavosOpcional = (rotulo: string) => centavosPositivo(rotulo).nullish().transform((v) => v ?? null);

const esquema = z
  .object({
    origem: textoCurto('a cidade de origem'),
    destino: textoCurto('a cidade do show'),
    segundaCidade: opcional(120),
    distanciaKm: z.number({ message: 'Informe a distância.' }).int('Distância em km inteiros.').min(0).max(20_000, 'Distância: no máximo 20.000 km.'),
    transporte: z.enum(['carro', 'aereo', 'onibus'], { message: 'Escolha o transporte.' }),
    /** Como a pessoa digita ("9,5"). */
    kmPorLitro: z.union([z.string(), z.number()]).nullish(),
    /** Como fica gravado (95). Entrada já gravada volta por aqui. */
    kmPorLitroDecimos: z.number().int().min(10).max(500).nullish(),
    precoLitroCentavos: centavosOpcional('Preço do litro'),
    precoLitroData: dataOpcional,
    pedagios: z
      .array(z.object({ nome: textoCurto('o nome da praça', 80), valorCentavos: centavosPositivo('Pedágio') }))
      .max(30, 'No máximo 30 praças de pedágio.')
      .default([]),
    passagemPorPessoaCentavos: centavosOpcional('Passagem'),
    passagemData: dataOpcional,
    pessoas: z.number({ message: 'Informe quantas pessoas viajam.' }).int().min(1, 'Pelo menos 1 pessoa.').max(60, 'No máximo 60 pessoas.'),
    alimentacaoPorPessoaCentavos: z.number({ message: 'Informe a alimentação por pessoa (0 se não houver).' }).int().min(0, 'Alimentação: valor inválido.'),
    alimentacaoCoberta: z.boolean().default(false),
    outros: z
      .array(
        z.object({
          nome: textoCurto('o nome do custo', 80),
          valorCentavos: centavosPositivo('Outros'),
          pessoas: z.number().int().min(1).max(60).nullish().transform((v) => v ?? null),
          observacao: opcional(200),
        }),
      )
      .max(30, 'No máximo 30 custos em Outros.')
      .default([]),
    /** Valor total da data (cachê artístico + ajuda de custo). */
    cacheCentavos: centavosPositivo('Cachê'),
    /** Ajuda de custo dentro do valor total: a comissão não incide sobre ela. Sem valor: 0. */
    ajudaCustoCentavos: z
      .number({ message: 'Ajuda de custo inválida.' })
      .int('Ajuda de custo inválida.')
      .min(0, 'A ajuda de custo não pode ser negativa.')
      .nullish()
      .transform((v) => v ?? 0),
    comissaoBp: z.number().int().min(0, 'Comissão de 0% a 100%.').max(10_000, 'Comissão de 0% a 100%.').default(COMISSAO_PADRAO_BP),
    data: data('Data do show'),
    incluso: z.string().max(2000, 'O que está incluído: no máximo 2.000 caracteres.').nullish().transform((v) => v?.trim() || ''),
  })
  .transform(({ kmPorLitro, kmPorLitroDecimos, ...e }, ctx) => {
    let decimos = kmPorLitroDecimos ?? null;
    if (decimos == null && kmPorLitro != null && String(kmPorLitro).trim() !== '') {
      try {
        decimos = kmPorLitroEmDecimos(String(kmPorLitro));
      } catch (err) {
        ctx.addIssue({ code: 'custom', message: (err as Error).message });
        return z.NEVER;
      }
    }
    return { ...e, kmPorLitroDecimos: decimos };
  })
  .superRefine((e, ctx) => {
    if (e.ajudaCustoCentavos > 0 && e.ajudaCustoCentavos >= e.cacheCentavos) {
      ctx.addIssue({ code: 'custom', message: 'A ajuda de custo precisa ser menor que o valor total.' });
    }
    if (e.transporte === 'carro') {
      if (e.kmPorLitroDecimos == null) ctx.addIssue({ code: 'custom', message: 'Informe o consumo do carro (km por litro).' });
      if (e.precoLitroCentavos == null) ctx.addIssue({ code: 'custom', message: 'Informe o preço do litro.' });
      if (e.precoLitroData == null) ctx.addIssue({ code: 'custom', message: 'Informe a data do preço do litro.' });
    } else {
      if (e.passagemPorPessoaCentavos == null) ctx.addIssue({ code: 'custom', message: 'Informe o valor da passagem por pessoa.' });
      if (e.passagemData == null) ctx.addIssue({ code: 'custom', message: 'Informe a data da cotação da passagem.' });
    }
  });

export type EntradaSimulacao = z.output<typeof esquema>;
export type EntradaBruta = z.input<typeof esquema>;

/** Valida e normaliza. Campos que não são do simulador (ex.: hospedagem) são descartados. */
export function validarEntrada(dados: unknown): EntradaSimulacao {
  const r = esquema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join(' '));
  return r.data;
}

export interface ContextoSimulacao {
  /** Alíquota de imposto da agência (bp) — fallback quando o artista não tem regime. */
  aliquotaImpostoBp: number | null;
  /** Regime tributário do artista. `null` = usa a alíquota da agência (fallback). */
  regimeTributario?: RegimeTributario | null;
  custoFixoCentavos: number;
  /** Shows do mês (verdes e amarelos) já na agenda, sem contar este. */
  showsNoMes: number;
  marcador: { boaBp: number; ressalvaBp: number };
  rateioIncompleto?: boolean;
}

export interface LinhaCusto {
  chave: 'combustivel' | 'pedagios' | 'transporte' | 'alimentacao' | 'outros';
  texto: string;
  valorCentavos: number;
  nota?: string;
}

export interface AnaliseSimulacao {
  linhas: LinhaCusto[];
  custosCentavos: number;
  comissaoCentavos: number;
  aliquotaImpostoBp: number | null;
  impostoCentavos: number;
  liquidoCentavos: number;
  custoFixoCentavos: number;
  showsConsiderados: number;
  rateioCentavos: number | null;
  rateioIncompleto: boolean;
  resultadoCentavos: number;
  margemBp: number;
  classe: ClasseMargem;
}

const VEREDITO: Record<ClasseMargem, string> = { vale: 'Vale a pena', ressalva: 'Vale com ressalva', nao_vale: 'Não vale a pena' };
export const veredito = (c: ClasseMargem) => VEREDITO[c];

const pessoasTexto = (n: number) => (n === 1 ? '1 pessoa' : `${n} pessoas`);

/** Análise interna: custos, comissão, imposto, rateio do fixo, margem e marcador. */
export function calcularSimulacao(e: EntradaSimulacao, ctx: ContextoSimulacao): AnaliseSimulacao {
  const linhas: LinhaCusto[] = [];
  if (e.transporte === 'carro') {
    const combustivel = Math.round((e.distanciaKm * 10 * e.precoLitroCentavos!) / e.kmPorLitroDecimos!);
    linhas.push({ chave: 'combustivel', texto: `Combustível (${e.distanciaKm} km ida e volta)`, valorCentavos: combustivel });
    if (e.pedagios.length) {
      linhas.push({ chave: 'pedagios', texto: `Pedágios (${e.pedagios.length} ${e.pedagios.length === 1 ? 'praça' : 'praças'})`, valorCentavos: e.pedagios.reduce((s, p) => s + p.valorCentavos, 0) });
    }
  } else {
    linhas.push({
      chave: 'transporte',
      texto: `${e.transporte === 'aereo' ? 'Passagem aérea' : 'Passagem de ônibus'} (${pessoasTexto(e.pessoas)})`,
      valorCentavos: e.passagemPorPessoaCentavos! * e.pessoas,
    });
  }
  // Alimentação é sempre linha própria. Coberta pelo contratante: fica marcada, sem sair da conta.
  linhas.push({
    chave: 'alimentacao',
    texto: `Alimentação (${pessoasTexto(e.pessoas)})`,
    valorCentavos: e.alimentacaoPorPessoaCentavos * e.pessoas,
    ...(e.alimentacaoCoberta && { nota: 'Contratante cobre a alimentação' }),
  });
  for (const o of e.outros) {
    linhas.push({
      chave: 'outros',
      texto: o.pessoas ? `${o.nome} (${pessoasTexto(o.pessoas)})` : o.nome,
      valorCentavos: o.valorCentavos * (o.pessoas ?? 1),
      ...(o.observacao && { nota: o.observacao }),
    });
  }

  const custosCentavos = linhas.reduce((s, l) => s + l.valorCentavos, 0);
  // Comissão só sobre o cachê artístico (valor total − ajuda de custo), como no show.
  const comissao = comissaoDoShow(e.cacheCentavos, e.ajudaCustoCentavos, e.comissaoBp);
  // Imposto por regime do artista (MEI/Simples/Presumido/Real). Sem regime, usa a alíquota da agência.
  const imp = calcularImposto(ctx.regimeTributario ?? null, {
    faturamentoCentavos: e.cacheCentavos,
    aliquotaAgenciaBp: ctx.aliquotaImpostoBp,
  });
  const impostoCentavos = imp.impostoCentavos;
  const showsConsiderados = ctx.showsNoMes + 1;
  const rateioCentavos = ratear(ctx.custoFixoCentavos, showsConsiderados);
  const m = calcularMargem({ cacheCentavos: e.cacheCentavos, comissaoCentavos: comissao, custosCentavos, rateioCentavos, impostoCentavos });
  return {
    linhas,
    custosCentavos,
    comissaoCentavos: comissao,
    aliquotaImpostoBp: ctx.aliquotaImpostoBp,
    impostoCentavos,
    custoFixoCentavos: ctx.custoFixoCentavos,
    showsConsiderados,
    rateioCentavos,
    rateioIncompleto: ctx.rateioIncompleto ?? false,
    ...m,
    classe: classificarMargem(m.margemBp, ctx.marcador),
  };
}

// ---------------------------------------------------------------------------
// Proposta externa: monta-se só com campos permitidos (nunca a partir da análise).
// ---------------------------------------------------------------------------

export interface PropostaExterna {
  titulo: string;
  contratante: string | null;
  nomeExibicao: string;
  cidade: string;
  data: string;
  cacheCentavos: number;
  incluso: string[];
}

export function propostaExterna(e: EntradaSimulacao, extra: { titulo: string; contratante: string | null; nomeExibicao: string }): PropostaExterna {
  return {
    titulo: extra.titulo,
    contratante: extra.contratante,
    nomeExibicao: extra.nomeExibicao,
    cidade: e.destino,
    data: e.data,
    cacheCentavos: e.cacheCentavos,
    incluso: e.incluso
      .split('\n')
      .map((l) => l.replace(/^[-•*]\s*/, '').trim())
      .filter(Boolean),
  };
}
