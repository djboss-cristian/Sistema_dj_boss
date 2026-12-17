'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { sugerirEscopo } from '@djboss/financeiro';
import { DialogoConfirmacao } from '@/components/dialogo-confirmacao';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { criarCategoriaAcao, juntarCategoriasAcao, moverCategoriaAcao, removerCategoriaAcao, renomearCategoriaAcao } from '../acoes-gerais';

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

/** Renomear, juntar e remover, cada um num "abrir" para não ocupar espaço. */
export function EditarCategoria({
  id,
  nome,
  destinos = [],
  lancamentos = 0,
}: {
  id: string;
  nome: string;
  destinos?: { id: string; nome: string }[];
  lancamentos?: number;
}) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
      <details>
        <summary className="cursor-pointer font-semibold underline">Renomear</summary>
        <Formulario acao={renomearCategoriaAcao} rotulo="Salvar nome" limparAoSalvar={false} className="mt-2 grid gap-2 sm:w-72">
          <input type="hidden" name="id" value={id} />
          <Campo rotulo="Novo nome" nome="nome" defaultValue={nome} required maxLength={60} />
        </Formulario>
      </details>
      {destinos.length > 0 && <JuntarCategoria id={id} nome={nome} destinos={destinos} lancamentos={lancamentos} />}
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
  // O caixa vem sugerido pelo nome da categoria (PF para o que é pessoal, PJ para o negócio).
  // A pessoa continua livre para escolher o outro antes de salvar.
  const [nome, setNome] = useState('');
  const [escopoEscolhido, setEscopoEscolhido] = useState<'' | 'pj' | 'pf'>('');
  const sugestao = nome.trim() ? sugerirEscopo(nome, tipo) : escopo;
  const escopoAtual = escopoEscolhido === '' ? sugestao : escopoEscolhido;
  return (
    <Formulario acao={criarCategoriaAcao} rotulo={tipo === 'despesa' ? 'Adicionar categoria de despesa' : 'Adicionar categoria de receita'} className="grid gap-3">
      <Campo
        rotulo="Nome"
        nome="nome"
        required
        maxLength={60}
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        placeholder={tipo === 'despesa' ? 'Ex.: Assinaturas' : 'Ex.: Publicidade'}
      />
      <Escolha
        rotulo="Caixa"
        nome="escopo"
        value={escopoAtual}
        onChange={(e) => setEscopoEscolhido(e.target.value as 'pj' | 'pf')}
        opcoes={[
          { valor: 'pj', texto: 'PJ — agência' },
          { valor: 'pf', texto: 'PF — pessoal' },
        ]}
        ajuda={`Sugerido pelo nome: ${sugestao === 'pf' ? 'PF (pessoal)' : 'PJ (agência)'}. Você pode trocar.`}
      />
      <input type="hidden" name="tipo" value={tipo} />
      {comLimite && <Campo rotulo="Limite por mês (R$, opcional)" nome="limite" inputMode="decimal" />}
    </Formulario>
  );
}

/** "Juntar com…": escolhe a categoria de destino (mesmo tipo e caixa) e confirma antes de mover tudo. */
function JuntarCategoria({ id, nome, destinos, lancamentos }: { id: string; nome: string; destinos: { id: string; nome: string }[]; lancamentos: number }) {
  const router = useRouter();
  const [destinoId, setDestinoId] = useState('');
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [ocupado, iniciar] = useTransition();
  const destino = destinos.find((d) => d.id === destinoId);

  function confirmar() {
    setErro('');
    iniciar(async () => {
      const r = await juntarCategoriasAcao(id, destinoId);
      if (r.erro) setErro(r.erro);
      else {
        setAberto(false);
        setMensagem(r.ok ?? '');
        router.refresh();
      }
    });
  }

  return (
    <details>
      <summary className="cursor-pointer font-semibold underline">Juntar com…</summary>
      <div className="mt-2 grid gap-2 sm:w-72">
        <label className="grid gap-1">
          <span className="rotulo">Juntar {nome} com</span>
          <select className="campo" value={destinoId} onChange={(e) => setDestinoId(e.target.value)}>
            <option value="">Escolha a categoria</option>
            {destinos.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nome}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="botao-secundario" disabled={!destinoId} onClick={() => setAberto(true)}>
          Juntar
        </button>
        {mensagem && (
          <p role="status" className="text-sm font-semibold">
            {mensagem}
          </p>
        )}
      </div>
      <DialogoConfirmacao
        aberto={aberto}
        titulo="Juntar categorias?"
        rotuloConfirmar="Juntar"
        ocupado={ocupado}
        erro={erro}
        aoConfirmar={confirmar}
        aoCancelar={() => {
          setAberto(false);
          setErro('');
        }}
      >
        <p>
          {lancamentos} {lancamentos === 1 ? 'lançamento' : 'lançamentos'} de <strong>{nome}</strong> {lancamentos === 1 ? 'passa' : 'passam'} para{' '}
          <strong>{destino?.nome}</strong>. Os limites de orçamento e as subcategorias vão junto (subcategorias de mesmo nome viram uma só).
        </p>
        <p className="font-semibold">{nome} será arquivada. Para desfazer, será preciso mover os lançamentos de volta, um a um.</p>
      </DialogoConfirmacao>
    </details>
  );
}
