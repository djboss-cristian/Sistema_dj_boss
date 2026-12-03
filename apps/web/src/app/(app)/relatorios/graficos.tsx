'use client';
/**
 * Gráficos dos relatórios, em SVG puro. Um eixo só, marcas finas, grade discreta, legenda sempre
 * que há duas séries, e a dica (tooltip) ao passar o mouse ou tocar. A tabela abaixo de cada
 * gráfico traz os mesmos números (para leitor de tela e para quem prefere ler).
 */
import { useState } from 'react';
import { useSaldosVisiveis } from '@/components/saldos';

const LARGURA = 720;
const ALTURA = 260;
const M = { topo: 16, direita: 16, base: 28, esquerda: 64 };

const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Rótulo curto do eixo: R$ 800, R$ 35 mil, R$ 1,2 mi. */
export function reaisCurto(centavos: number): string {
  const v = centavos / 100;
  const sinal = v < 0 ? '− ' : '';
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${sinal}R$ ${(a / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (a >= 1_000) return `${sinal}R$ ${(a / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`;
  return `${sinal}R$ ${a.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
}

/** Marcas redondas do eixo (1, 2, 2,5 ou 5 × 10ⁿ). */
function marcas(min: number, max: number, n = 4): number[] {
  if (max === min) max = min + 100;
  const bruto = (max - min) / n;
  const base = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((k) => k * base).find((p) => p >= bruto) ?? bruto;
  const ini = Math.floor(min / passo) * passo;
  const fim = Math.ceil(max / passo) * passo;
  const r: number[] = [];
  for (let v = ini; v <= fim + passo / 2; v += passo) r.push(Math.round(v));
  return r;
}

function Legenda({ itens }: { itens: { cor: string; texto: string; tipo?: 'barra' | 'linha' | 'faixa' }[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-texto-suave">
      {itens.map((i) => (
        <li key={i.texto} className="flex items-center gap-2">
          {i.tipo === 'linha' ? (
            <span aria-hidden className="h-0.5 w-4 rounded" style={{ background: i.cor }} />
          ) : i.tipo === 'faixa' ? (
            <span aria-hidden className="h-3 w-4 rounded-sm" style={{ background: i.cor, opacity: 0.18 }} />
          ) : (
            <span aria-hidden className="h-3 w-3 rounded-sm" style={{ background: i.cor }} />
          )}
          {i.texto}
        </li>
      ))}
    </ul>
  );
}

function Dica({ x, titulo, linhas }: { x: number; titulo: string; linhas: { cor: string; texto: string; valor: string }[] }) {
  // Fica do lado de dentro do gráfico: perto da borda direita, abre para a esquerda.
  const pct = (x / LARGURA) * 100;
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-2 z-10 min-w-44 rounded-lg border border-borda bg-superficie px-3 py-2 text-sm shadow-md"
      style={pct > 60 ? { right: `${100 - pct + 2}%` } : { left: `${pct + 2}%` }}
    >
      <p className="font-semibold">{titulo}</p>
      {linhas.map((l) => (
        <p key={l.texto} className="mt-0.5 flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-texto-suave">
            <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: l.cor }} />
            {l.texto}
          </span>
          <span className="tabular-nums">{l.valor}</span>
        </p>
      ))}
    </div>
  );
}

const ENTRADA = 'var(--grafico-entrada)';
const SAIDA = 'var(--grafico-saida)';

/** Coluna com cantos de 4px só na ponta (a base fica reta). */
function coluna(x: number, y0: number, largura: number, altura: number): string {
  if (altura <= 0) return '';
  const r = Math.min(4, altura, largura / 2);
  const topo = y0 - altura;
  return `M${x},${y0} V${topo + r} Q${x},${topo} ${x + r},${topo} H${x + largura - r} Q${x + largura},${topo} ${x + largura},${topo + r} V${y0} Z`;
}

export function GraficoEntradasSaidas({
  meses,
  titulo,
}: {
  meses: { rotulo: string; titulo: string; entradas: number; saidas: number }[];
  titulo: string;
}) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const max = Math.max(0, ...meses.flatMap((m) => [m.entradas, m.saidas]));
  const ticks = marcas(0, max);
  const topoEixo = ticks.at(-1)!;
  const areaL = LARGURA - M.esquerda - M.direita;
  const areaA = ALTURA - M.topo - M.base;
  const y = (v: number) => M.topo + areaA - (v / topoEixo) * areaA;
  const faixa = areaL / Math.max(1, meses.length);
  const barra = Math.min(24, (faixa - 12) / 2);

  return (
    <figure className="relative">
      <figcaption className="sr-only">{titulo}</figcaption>
      <Legenda
        itens={[
          { cor: ENTRADA, texto: 'Entradas' },
          { cor: SAIDA, texto: 'Saídas' },
        ]}
      />
      <div className="relative overflow-x-auto">
        <svg viewBox={`0 0 ${LARGURA} ${ALTURA}`} className="w-full min-w-[36rem]" role="img" aria-label={titulo} onMouseLeave={() => setAtivo(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.esquerda} x2={LARGURA - M.direita} y1={y(t)} y2={y(t)} stroke="var(--borda)" strokeWidth={1} />
              <text x={M.esquerda - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--texto-suave)" className="tabular-nums">
                {reaisCurto(t)}
              </text>
            </g>
          ))}
          {meses.map((m, i) => {
            const x0 = M.esquerda + i * faixa;
            const meio = x0 + faixa / 2;
            return (
              <g key={m.rotulo}>
                {ativo === i && <rect x={x0} y={M.topo} width={faixa} height={areaA} fill="var(--superficie-2)" />}
                <path d={coluna(meio - barra - 1, y(0), barra, y(0) - y(m.entradas))} fill={ENTRADA} />
                <path d={coluna(meio + 1, y(0), barra, y(0) - y(m.saidas))} fill={SAIDA} />
                <text x={meio} y={ALTURA - 8} textAnchor="middle" fontSize={11} fill="var(--texto-suave)">
                  {m.rotulo}
                </text>
                {/* Área de toque maior que a barra. */}
                <rect
                  x={x0}
                  y={M.topo}
                  width={faixa}
                  height={areaA + M.base}
                  fill="transparent"
                  onMouseEnter={() => setAtivo(i)}
                  onClick={() => setAtivo(ativo === i ? null : i)}
                />
              </g>
            );
          })}
        </svg>
        {ativo != null && meses[ativo] && (
          <Dica
            x={M.esquerda + (ativo + 0.5) * faixa}
            titulo={meses[ativo].titulo}
            linhas={[
              { cor: ENTRADA, texto: 'Entradas', valor: reais(meses[ativo].entradas) },
              { cor: SAIDA, texto: 'Saídas', valor: reais(meses[ativo].saidas) },
              { cor: 'transparent', texto: 'Resultado', valor: reais(meses[ativo].entradas - meses[ativo].saidas) },
            ]}
          />
        )}
      </div>
    </figure>
  );
}

export function GraficoSaldo({
  pontos,
  titulo,
}: {
  pontos: { rotulo: string; titulo: string; saldo: number; minimo: number; maximo: number }[];
  titulo: string;
}) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const visivel = useSaldosVisiveis();
  if (!visivel) {
    return (
      <p className="rounded-lg border border-dashed border-borda px-4 py-10 text-center text-texto-suave">
        Gráfico do saldo oculto. Use “Mostrar saldos” para ver.
      </p>
    );
  }
  const valores = pontos.flatMap((p) => [p.saldo, p.minimo, p.maximo]);
  const ticks = marcas(Math.min(0, ...valores), Math.max(0, ...valores));
  const lo = ticks[0]!;
  const hi = ticks.at(-1)!;
  const areaL = LARGURA - M.esquerda - M.direita;
  const areaA = ALTURA - M.topo - M.base;
  const y = (v: number) => M.topo + areaA - ((v - lo) / (hi - lo || 1)) * areaA;
  const passo = areaL / Math.max(1, pontos.length);
  const x = (i: number) => M.esquerda + passo * (i + 0.5);
  const linha = pontos.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.saldo)}`).join(' ');
  const faixa =
    pontos.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.maximo)}`).join(' ') +
    pontos
      .map((p, i) => ({ p, i }))
      .reverse()
      .map(({ p, i }) => ` L${x(i)},${y(p.minimo)}`)
      .join('') +
    ' Z';
  const ultimo = pontos.length - 1;

  return (
    <figure className="relative">
      <figcaption className="sr-only">{titulo}</figcaption>
      <Legenda
        itens={[
          { cor: ENTRADA, texto: 'Saldo provável', tipo: 'linha' },
          { cor: ENTRADA, texto: 'Faixa (entradas 20% abaixo ou acima)', tipo: 'faixa' },
        ]}
      />
      <div className="relative overflow-x-auto">
        <svg viewBox={`0 0 ${LARGURA} ${ALTURA}`} className="w-full min-w-[36rem]" role="img" aria-label={titulo} onMouseLeave={() => setAtivo(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={M.esquerda}
                x2={LARGURA - M.direita}
                y1={y(t)}
                y2={y(t)}
                stroke={t === 0 ? 'var(--texto-suave)' : 'var(--borda)'}
                strokeWidth={1}
              />
              <text x={M.esquerda - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--texto-suave)">
                {reaisCurto(t)}
              </text>
            </g>
          ))}
          <path d={faixa} fill={ENTRADA} opacity={0.12} />
          {ativo != null && <line x1={x(ativo)} x2={x(ativo)} y1={M.topo} y2={M.topo + areaA} stroke="var(--texto-suave)" strokeWidth={1} />}
          <path d={linha} fill="none" stroke={ENTRADA} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {pontos.map((p, i) => (
            <g key={p.rotulo}>
              {(i === ultimo || i === ativo) && (
                <circle cx={x(i)} cy={y(p.saldo)} r={5} fill={p.saldo < 0 ? 'var(--status-vermelho)' : ENTRADA} stroke="var(--superficie)" strokeWidth={2} />
              )}
              <text x={x(i)} y={ALTURA - 8} textAnchor="middle" fontSize={11} fill="var(--texto-suave)">
                {p.rotulo}
              </text>
              <rect
                x={x(i) - passo / 2}
                y={M.topo}
                width={passo}
                height={areaA + M.base}
                fill="transparent"
                onMouseEnter={() => setAtivo(i)}
                onClick={() => setAtivo(ativo === i ? null : i)}
              />
            </g>
          ))}
          {ativo == null && pontos[ultimo] && (
            <text x={x(ultimo)} y={y(pontos[ultimo].saldo) - 12} textAnchor="end" fontSize={12} fontWeight={600} fill="var(--texto)">
              {reaisCurto(pontos[ultimo].saldo)}
            </text>
          )}
        </svg>
        {ativo != null && pontos[ativo] && (
          <Dica
            x={x(ativo)}
            titulo={pontos[ativo].titulo}
            linhas={[
              { cor: ENTRADA, texto: 'Saldo provável', valor: reais(pontos[ativo].saldo) },
              { cor: 'transparent', texto: 'Se entrar 20% menos', valor: reais(pontos[ativo].minimo) },
              { cor: 'transparent', texto: 'Se entrar 20% mais', valor: reais(pontos[ativo].maximo) },
            ]}
          />
        )}
      </div>
    </figure>
  );
}
