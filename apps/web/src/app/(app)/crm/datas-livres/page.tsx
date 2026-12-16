import type { Metadata } from 'next';
import Link from 'next/link';
import { listarLinksDatasLivres } from '@djboss/crm';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { exigirModulo } from '@/lib/sessao';
import { GerenciarLinks } from './gerenciar-links';

export const metadata: Metadata = { title: 'Datas livres' };

const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Link público de datas livres: o contratante vê os dias livres e pede uma data (vira lead). */
export default async function PaginaDatasLivres() {
  const acesso = await exigirModulo('crm');
  const [links] = await Promise.all([listarLinksDatasLivres(db(), acesso)]);
  const hoje = hojeEmSaoPaulo();

  return (
    <>
      <CabecalhoPagina
        titulo="Datas livres"
        ajuda="Crie um link para o contratante ver os dias livres e pedir uma data. O pedido entra no funil como lead. O link mostra só as datas: nunca show, cliente ou valor."
        acao={
          <Link href="/crm" className="botao-secundario">
            Voltar ao CRM
          </Link>
        }
      />

      <GerenciarLinks />

      <section className="painel mt-4" aria-label="Links criados">
        <h2 className="text-xl font-bold">Links criados</h2>
        {links.length === 0 ? (
          <p className="ajuda mt-2">Nenhum link ainda.</p>
        ) : (
          <ul className="mt-3 divide-y divide-borda">
            {links.map((l) => {
              const expirado = l.expiraEm.slice(0, 10) < hoje;
              const status = l.desativadoEm ? 'Desativado' : expirado ? 'Vencido' : 'Ativo';
              return (
                <li key={l.id} className="grid gap-1 py-3">
                  <p className="break-all font-mono text-sm">/datas/{l.token}</p>
                  <p className="text-sm text-texto-suave">
                    Meses: {l.meses.join(', ')} · vale até {dataBR(l.expiraEm.slice(0, 10))} · <strong>{status}</strong>
                  </p>
                </li>
              );
            })}
          </ul>
        )}
        <p className="ajuda mt-3">O endereço completo é o seu domínio + o caminho acima (ex.: https://djboss.com.br/datas/…).</p>
      </section>
    </>
  );
}
