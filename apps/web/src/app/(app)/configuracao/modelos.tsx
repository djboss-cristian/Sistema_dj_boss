import { TIPOS_DE_QUARTO_FIXOS } from '@djboss/financeiro';
import { ROTULOS_MODELO, TIPOS_MODELO, type ModeloDocumento, type TipoModelo } from '@djboss/producao';
import { Campo, Formulario } from '@/components/formulario';
import { arquivarModeloAcao, criarModeloAcao, editarModeloAcao, marcarPadraoAcao } from './acoes';

const COLUNAS_ROOM = [
  { chave: 'tipo', rotulo: 'Quarto' },
  { chave: 'hospedes', rotulo: 'Quem fica' },
];
const COLUNAS_VOO = [
  { chave: 'nome', rotulo: 'Nome' },
  { chave: 'origem', rotulo: 'Aeroporto de origem' },
];

const AJUDA: Record<TipoModelo, string> = {
  rider_camarim: 'Texto que a ficha de um show novo já traz. Cada show pode ajustar o seu.',
  rider_tecnico: 'Texto que a ficha de um show novo já traz. Cada show pode ajustar o seu.',
  rider_efeitos: 'Texto que a ficha de um show novo já traz. Cada show pode ajustar o seu.',
  room_list: 'Quartos que a equipe fixa costuma usar.',
  flight_list: 'Quem viaja nos shows com transporte aéreo e de onde sai.',
  checklist: 'Itens de conferência. Um por linha.',
};

/** Campos do conteúdo conforme o tipo. Linhas das listas: "m_<n>_<coluna>". */
function CamposDoConteudo({ tipo, conteudo }: { tipo: TipoModelo; conteudo?: unknown }) {
  if (tipo === 'room_list' || tipo === 'flight_list') {
    const colunas = tipo === 'room_list' ? COLUNAS_ROOM : COLUNAS_VOO;
    const atuais = Array.isArray(conteudo) ? (conteudo as Record<string, string>[]) : [];
    const linhas = [...atuais, {}, {}];
    return (
      <fieldset className="grid gap-2">
        <legend className="rotulo">Linhas (deixe em branco para não usar)</legend>
        <input type="hidden" name="linhas" value={linhas.length} />
        {linhas.map((l, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[10rem_1fr]">
            {colunas.map((col) =>
              tipo === 'room_list' && col.chave === 'tipo' ? (
                <select key={col.chave} name={`m_${i}_${col.chave}`} defaultValue={l[col.chave] ?? ''} className="campo" aria-label={`${col.rotulo}, linha ${i + 1}`}>
                  <option value="">{col.rotulo}…</option>
                  {TIPOS_DE_QUARTO_FIXOS.map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.texto}
                    </option>
                  ))}
                </select>
              ) : (
                <input key={col.chave} name={`m_${i}_${col.chave}`} defaultValue={l[col.chave] ?? ''} className="campo" placeholder={col.rotulo} aria-label={`${col.rotulo}, linha ${i + 1}`} />
              ),
            )}
          </div>
        ))}
      </fieldset>
    );
  }
  const valor = tipo === 'checklist' ? (Array.isArray(conteudo) ? (conteudo as string[]).join('\n') : '') : typeof conteudo === 'string' ? conteudo : '';
  return (
    <label className="block">
      <span className="rotulo">{tipo === 'checklist' ? 'Itens (um por linha)' : 'Texto'}</span>
      <textarea name="conteudo" defaultValue={valor} rows={tipo === 'checklist' ? 6 : 8} required className="campo py-2" />
    </label>
  );
}

/** Seção "Modelos de documento": vários modelos por tipo, um deles padrão. */
export function ModelosDeDocumento({ modelos }: { modelos: Record<TipoModelo, ModeloDocumento[]> }) {
  return (
    <section id="modelos-documento" className="mb-4 grid gap-3" aria-labelledby="t-modelos-doc">
      <div>
        <h3 id="t-modelos-doc" className="text-lg font-bold">
          Modelos de documento
        </h3>
        <p className="ajuda mt-1">
          Riders, room list, flight list e checklist. Cada tipo pode ter vários modelos, com um marcado como padrão: é o que a ficha de um show novo já traz. Na ficha, “Usar modelo” troca o conteúdo
          daquele show.
        </p>
      </div>
      <ul className="grid gap-3 md:grid-cols-2">
        {TIPOS_MODELO.map((tipo) => {
          const lista = modelos[tipo];
          const semPadrao = lista.length > 0 && !lista.some((m) => m.padrao);
          return (
            <li key={tipo} className={`painel ${semPadrao ? 'border-amarelo/60' : ''}`}>
              <h4 className="text-lg font-bold">{ROTULOS_MODELO[tipo]}</h4>
              <p className="ajuda mt-1">{AJUDA[tipo]}</p>
              {lista.length === 0 && <p className="ajuda mt-2">Nenhum modelo ainda.</p>}
              {semPadrao && <p className="ajuda mt-2 text-amarelo">Sem modelo padrão: a ficha nova vem em branco.</p>}
              <ul className="mt-2 grid gap-2">
                {lista.map((m) => (
                  <li key={m.id} className="rounded-xl border border-borda p-3">
                    <details>
                      <summary className="flex cursor-pointer items-baseline justify-between gap-3 font-semibold">
                        <span>{m.nome}</span>
                        {m.padrao && <span className="shrink-0 text-xs font-semibold text-verde">Padrão</span>}
                      </summary>
                      <Formulario acao={editarModeloAcao} rotulo="Salvar modelo" variante="secundario" limparAoSalvar={false} className="mt-3 grid gap-3">
                        <input type="hidden" name="id" value={m.id} />
                        <input type="hidden" name="tipo" value={tipo} />
                        <Campo rotulo="Nome do modelo" nome="nome" defaultValue={m.nome} required maxLength={80} />
                        <CamposDoConteudo tipo={tipo} conteudo={m.conteudo} />
                      </Formulario>
                    </details>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {!m.padrao && (
                        <Formulario acao={marcarPadraoAcao} rotulo="Marcar como padrão" rotuloEnviando="Marcando…" variante="secundario" limparAoSalvar={false} className="flex items-start">
                          <input type="hidden" name="id" value={m.id} />
                        </Formulario>
                      )}
                      <Formulario acao={arquivarModeloAcao} rotulo="Arquivar" rotuloEnviando="Arquivando…" variante="secundario" limparAoSalvar={false} className="flex items-start">
                        <input type="hidden" name="id" value={m.id} />
                      </Formulario>
                    </div>
                  </li>
                ))}
              </ul>
              <details className="mt-3">
                <summary className="cursor-pointer font-semibold">Novo modelo</summary>
                <Formulario acao={criarModeloAcao} rotulo="Criar modelo" rotuloEnviando="Criando…" className="mt-3 grid gap-3">
                  <input type="hidden" name="tipo" value={tipo} />
                  <Campo rotulo="Nome do modelo" nome="nome" placeholder="Ex.: Rider clube" required maxLength={80} />
                  <CamposDoConteudo tipo={tipo} />
                  {lista.length > 0 && (
                    <label className="flex items-center gap-2">
                      <input type="checkbox" name="padrao" /> <span>Marcar como padrão</span>
                    </label>
                  )}
                </Formulario>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
