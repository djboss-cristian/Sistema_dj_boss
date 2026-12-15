import type { Metadata } from 'next';
import Link from 'next/link';
import { tem } from '@djboss/core';
import { GRUPOS_ETIQUETA, listarEtiquetas } from '@djboss/crm';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { exigirModulo } from '@/lib/sessao';
import { criarEtiquetaAcao } from '../acoes';
import { Etiqueta } from '../componentes';

export const metadata: Metadata = { title: 'Etiquetas do CRM' };

export default async function PaginaEtiquetas() {
  const acesso = await exigirModulo('crm');
  const grupos = await listarEtiquetas(db(), acesso);
  return (
    <>
      <p className="mb-2">
        <Link href="/crm" className="text-sm font-semibold text-texto-suave hover:underline">
          ‹ CRM
        </Link>
      </p>
      <CabecalhoPagina titulo="Etiquetas" ajuda="Servem para filtrar a carteira: tipo de evento, região, pagamento, origem, temperatura e estágio. A etiqueta de tipo de evento conta no cadastro completo." />
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="grid content-start gap-4">
          {grupos.map((g) => (
            <section key={g.grupo} className="painel painel-interativo" aria-label={g.titulo}>
              <h2 className="text-lg font-bold">{g.titulo}</h2>
              {g.etiquetas.length ? (
                <p className="mt-2 flex flex-wrap gap-1">
                  {g.etiquetas.map((e) => (
                    <Etiqueta key={e.id} nome={e.nome} cor={e.cor} />
                  ))}
                </p>
              ) : (
                <p className="mt-2 text-sm text-texto-suave">Nenhuma ainda.</p>
              )}
            </section>
          ))}
        </div>
        {tem(acesso, 'crm', 'editar') && (
          <aside className="painel content-start self-start">
            <h2 className="text-lg font-bold">Nova etiqueta</h2>
            <div className="mt-3">
              <Formulario acao={criarEtiquetaAcao} rotulo="Criar etiqueta" rotuloEnviando="Criando…">
                <Campo rotulo="Nome" nome="nome" required maxLength={60} placeholder="Ex.: Formatura" />
                <Escolha rotulo="Grupo" nome="grupo" defaultValue="livre" opcoes={GRUPOS_ETIQUETA.map((g) => ({ valor: g.valor, texto: g.texto }))} />
                <label className="block">
                  <span className="rotulo">Cor</span>
                  <input type="color" name="cor" defaultValue="#6b5e52" className="h-11 w-24 cursor-pointer rounded-xl border border-borda bg-transparent" />
                </label>
              </Formulario>
            </div>
          </aside>
        )}
      </div>
    </>
  );
}
