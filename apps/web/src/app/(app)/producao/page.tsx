import type { Metadata } from 'next';
import Link from 'next/link';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { listarQuadro, type CartaoDoQuadro } from '@djboss/producao';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { SeloEvento } from '../eventos/componentes';

export const metadata: Metadata = { title: 'Produção' };

const COLUNAS: { status: CartaoDoQuadro['statusFicha']; titulo: string; vazio: string }[] = [
  { status: 'sem_ficha', titulo: 'Sem ficha', vazio: 'Todo show já tem ficha aberta.' },
  { status: 'em_edicao', titulo: 'Em edição', vazio: 'Nenhuma ficha em edição.' },
  { status: 'pronta', titulo: 'Pronta', vazio: 'Nenhuma ficha pronta ainda.' },
];

function Cartao({ c }: { c: CartaoDoQuadro }) {
  const pend = c.pendentes ?? 0;
  const borda = c.statusFicha === 'sem_ficha' ? 'border-l-borda' : pend > 0 ? 'border-l-amarelo' : 'border-l-verde';
  return (
    <li>
      <Link href={`/producao/${c.eventoId}`} className={`painel block border-l-4 ${borda} hover:border-dourado`}>
        <p className="text-sm text-texto-suave">
          {dataBR(c.data)} · {c.cidade}
        </p>
        <p className="font-bold">{c.nome}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <SeloEvento status={c.statusShow} />
          {c.pendentes == null ? (
            <span className="text-texto-suave">Abrir ficha</span>
          ) : pend > 0 ? (
            <span className="font-semibold text-amarelo">{pend === 1 ? '1 pendente' : `${pend} pendentes`}</span>
          ) : (
            <span className="font-semibold text-verde">Sem pendências</span>
          )}
          {c.checklistTotal > 0 && (
            <span className="text-texto-suave">
              Checklist {c.checklistFeitos}/{c.checklistTotal}
            </span>
          )}
          {c.anexos > 0 && <span className="text-texto-suave">{c.anexos === 1 ? '1 anexo' : `${c.anexos} anexos`}</span>}
        </div>
      </Link>
    </li>
  );
}

export default async function PaginaProducao() {
  const acesso = await exigirModulo('producao');
  const cartoes = await listarQuadro(db(), acesso, hojeEmSaoPaulo());

  return (
    <>
      <CabecalhoPagina titulo="Produção" ajuda="A ficha de cada show daqui para a frente. Abra um cartão para preencher contatos, transporte, hospedagem e checklists." />
      {cartoes.length === 0 ? (
        <p className="painel">Nenhum show daqui para a frente que você possa acompanhar. Quando houver, ele aparece aqui.</p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          {COLUNAS.map((col) => {
            const lista = cartoes.filter((c) => c.statusFicha === col.status);
            return (
              <section key={col.status} aria-labelledby={`col-${col.status}`}>
                <h2 id={`col-${col.status}`} className="mb-2 text-lg font-bold">
                  {col.titulo} <span className="text-texto-suave">({lista.length})</span>
                </h2>
                {lista.length === 0 ? (
                  <p className="ajuda">{col.vazio}</p>
                ) : (
                  <ul className="grid gap-3">
                    {lista.map((c) => (
                      <Cartao key={c.eventoId} c={c} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
