import type { Metadata } from 'next';
import Link from 'next/link';
import { hojeEmSaoPaulo, nomeDoEscopo, saudeDoCaixa, type Nivel } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { BotaoSaldos, Saldo } from '@/components/saldos';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { mesPorExtenso } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { Valor } from '../componentes';

export const metadata: Metadata = { title: 'Saúde do caixa' };

const ESTILO: Record<Nivel, { selo: string; borda: string; texto: string }> = {
  critico: { selo: 'Urgente', borda: 'border-vermelho/60', texto: 'text-vermelho' },
  atencao: { selo: 'Atenção', borda: 'border-amarelo/60', texto: 'text-amarelo' },
  bom: { selo: 'Tudo certo', borda: 'border-verde/60', texto: 'text-verde' },
};

const RESUMO: Record<Nivel, string> = {
  critico: 'Precisa de ação agora',
  atencao: 'Pede atenção',
  bom: 'Saudável',
};

export default async function PaginaSaude() {
  const acesso = await exigirModulo('financeiro');
  const hoje = hojeEmSaoPaulo();
  const escopo = await escopoAtual();
  const s = await saudeDoCaixa(db(), acesso, escopo, hoje);

  return (
    <>
      <CabecalhoPagina
        titulo={`Saúde do caixa · ${escopo.toUpperCase()}`}
        ajuda={`Recomendações a partir dos lançamentos do caixa ${nomeDoEscopo(escopo).toLowerCase()}: atrasos, projeção, fôlego e gastos dos últimos 3 meses. São regras simples, não substituem o contador.`}
        acao={<BotaoSaldos />}
      />

      <section className={`painel mb-6 border-2 ${ESTILO[s.nivel].borda}`} aria-labelledby="diagnostico">
        <p className={`text-sm font-semibold ${ESTILO[s.nivel].texto}`}>{ESTILO[s.nivel].selo}</p>
        <h2 id="diagnostico" className="text-2xl font-bold">
          {RESUMO[s.nivel]}
        </h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-texto-suave">Saldo realizado</dt>
            <dd className="text-xl font-bold">
              <Saldo centavos={s.dados.saldoCentavos} />
            </dd>
          </div>
          <div>
            <dt className="text-sm text-texto-suave">Gasto médio por mês</dt>
            <dd className="text-xl font-bold">
              <Valor centavos={s.dados.gastoMedioCentavos} />
            </dd>
            <dd className="ajuda">últimos 3 meses fechados</dd>
          </div>
          <div>
            <dt className="text-sm text-texto-suave">Fôlego</dt>
            <dd className="text-xl font-bold">
              {s.mesesDeFolego == null ? '—' : `${s.mesesDeFolego.toLocaleString('pt-BR')} ${s.mesesDeFolego === 1 ? 'mês' : 'meses'}`}
            </dd>
            <dd className="ajuda">quanto tempo o saldo cobre o gasto médio</dd>
          </div>
        </dl>
        {s.dados.menorSaldoProjetado && (
          <p className="ajuda mt-3">
            Menor saldo projetado nos próximos 3 meses: <Saldo centavos={s.dados.menorSaldoProjetado.saldoCentavos} className="font-semibold" />{' '}
            em {mesPorExtenso(s.dados.menorSaldoProjetado.mes).toLowerCase()}.
          </p>
        )}
      </section>

      <h2 className="mb-3 text-xl font-bold">Recomendações</h2>
      <ul className="grid gap-3">
        {s.recomendacoes.map((r) => (
          <li key={r.chave} className={`painel border-l-4 ${ESTILO[r.nivel].borda} transition-colors hover:bg-superficie-2/30`}>
            <p className={`text-sm font-semibold ${ESTILO[r.nivel].texto}`}>{ESTILO[r.nivel].selo}</p>
            <p className="font-semibold">{r.titulo}</p>
            <p className="mt-1 text-texto-suave">{r.texto}</p>
            {r.href && (
              <Link href={r.href} className="mt-2 inline-flex min-h-10 items-center text-sm font-semibold text-acento underline underline-offset-2">
                Resolver
              </Link>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
