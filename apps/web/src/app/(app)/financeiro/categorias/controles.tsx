import { Campo, Formulario } from '@/components/formulario';
import { criarCategoriaAcao, moverCategoriaAcao, removerCategoriaAcao, renomearCategoriaAcao } from '../acoes-gerais';

/** Setas para mudar a posição da categoria na lista. */
export function SetasCategoria({ id, nome, primeira, ultima }: { id: string; nome: string; primeira: boolean; ultima: boolean }) {
  return (
    <form action={moverCategoriaAcao} className="flex shrink-0 gap-1">
      <input type="hidden" name="id" value={id} />
      <button type="submit" name="direcao" value="subir" disabled={primeira} className="botao-secundario min-h-9 px-2.5 text-sm" aria-label={`Subir ${nome}`}>
        ↑
      </button>
      <button type="submit" name="direcao" value="descer" disabled={ultima} className="botao-secundario min-h-9 px-2.5 text-sm" aria-label={`Descer ${nome}`}>
        ↓
      </button>
    </form>
  );
}

/** Renomear e remover, cada um num "abrir" para não ocupar espaço. */
export function EditarCategoria({ id, nome }: { id: string; nome: string }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
      <details>
        <summary className="cursor-pointer font-semibold underline">Renomear</summary>
        <Formulario acao={renomearCategoriaAcao} rotulo="Salvar nome" limparAoSalvar={false} className="mt-2 grid gap-2 sm:w-72">
          <input type="hidden" name="id" value={id} />
          <Campo rotulo="Novo nome" nome="nome" defaultValue={nome} required maxLength={60} />
        </Formulario>
      </details>
      <details>
        <summary className="cursor-pointer font-semibold text-vermelho underline">Remover</summary>
        <Formulario acao={removerCategoriaAcao} rotulo={`Remover ${nome}`} variante="perigo" className="mt-2 grid gap-2 sm:w-72">
          <input type="hidden" name="id" value={id} />
          <p className="ajuda">Sai das listas e dos formulários. Os lançamentos antigos continuam com ela, e você pode restaurar depois.</p>
        </Formulario>
      </details>
    </div>
  );
}

export function NovaCategoria({ escopo, tipo, comLimite = false }: { escopo: 'pj' | 'pf'; tipo: 'receita' | 'despesa'; comLimite?: boolean }) {
  return (
    <Formulario acao={criarCategoriaAcao} rotulo={tipo === 'despesa' ? 'Adicionar categoria de despesa' : 'Adicionar categoria de receita'} className="grid gap-3">
      <input type="hidden" name="escopo" value={escopo} />
      <input type="hidden" name="tipo" value={tipo} />
      <Campo rotulo="Nome" nome="nome" required maxLength={60} placeholder={tipo === 'despesa' ? 'Ex.: Assinaturas' : 'Ex.: Publicidade'} />
      {comLimite && <Campo rotulo="Limite por mês (R$, opcional)" nome="limite" inputMode="decimal" />}
    </Formulario>
  );
}
