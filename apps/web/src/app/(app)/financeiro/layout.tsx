import Link from 'next/link';
import { tem } from '@djboss/core';
import { aplicarOrdem, atualizarCategoriasPadrao, contarParaConfirmar, ESCOPOS, garantirCategoriasDoEscopo, lerPreferencia, sincronizarRecorrentes } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { exigirModulo } from '@/lib/sessao';
import { ABAS_FINANCEIRO, CHAVES_ABAS, PREF_ABAS } from './abas';
import { trocarEscopoAcao } from './acoes-gerais';
import { SubNavFinanceiroAgrupado, organizarPorGrupo } from './sub-nav-agrupado';

export default async function LayoutFinanceiro({ children }: { children: React.ReactNode }) {
  const acesso = await exigirModulo('financeiro');
  // Completa os meses das despesas fixas até o horizonte (mês atual + 12). Não duplica.
  try {
    await sincronizarRecorrentes(db(), acesso.usuarioId);
  } catch (e) {
    console.error('Falha ao gerar despesas recorrentes', e);
  }
  const escopo = await escopoAtual();
  // Caixa que nunca teve categoria (ex.: o PF logo depois de separar PJ e PF) ganha as iniciais.
  if (tem(acesso, 'financeiro', 'editar')) {
    await garantirCategoriasDoEscopo(db(), acesso, escopo).catch((e) => console.error('Falha ao criar categorias iniciais', e));
    // Instalações antigas recebem uma vez as categorias padrão novas (versão guardada na configuração).
    await atualizarCategoriasPadrao(db(), acesso).catch((e) => console.error('Falha ao atualizar categorias padrão', e));
  }
  const ordemSalva = await lerPreferencia<string[]>(db(), acesso.usuarioId, PREF_ABAS, []);
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const paraConfirmar = podeEditar ? await contarParaConfirmar(db(), acesso).catch(() => 0) : 0;
  const { grupos } = organizarPorGrupo(aplicarOrdem(CHAVES_ABAS, ordemSalva), podeEditar);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <form action={trocarEscopoAcao} className="segmento" aria-label="Escolher o caixa">
          {ESCOPOS.map((e) => (
            <button key={e.valor} type="submit" name="escopo" value={e.valor} aria-pressed={escopo === e.valor}>
              {e.longo}
            </button>
          ))}
        </form>
        {tem(acesso, 'financeiro', 'editar') && (
          <Link href="/financeiro/novo" className="botao-principal min-h-11 w-full sm:w-auto">
            <span aria-hidden className="text-xl leading-none">
              +
            </span>
            Novo lançamento
          </Link>
        )}
      </div>
      <SubNavFinanceiroAgrupado
        grupos={grupos}
        podeEditar={podeEditar}
        onNovoLancamento={() => {
          // Navega para nova lançamento via router
          if (typeof window !== 'undefined') window.location.href = '/financeiro/novo';
        }}
      />
      {children}
    </>
  );
}
