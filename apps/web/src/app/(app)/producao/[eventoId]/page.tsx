import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AcessoNegado, dataHora, tem } from '@djboss/core';
import { pessoasDoSistema } from '@djboss/eventos';
import { TIPOS_DE_QUARTO } from '@djboss/financeiro';
import {
  abrirFicha,
  campoVisivel,
  COLUNAS_VOO,
  formatarTelefone,
  FUNCOES_CONTATO,
  lerQuartos,
  lerVoos,
  linkSite,
  linkWaze,
  linkWhatsApp,
  listarTodosOsModelos,
  minutaDoShow,
  NOMES_STATUS_CAMPO,
  nomeDoQuarto,
  valoresDaSecao,
  type CampoDaFicha,
  type FichaCompleta,
  type SecaoDaFicha,
  type StatusCampo,
  type TipoModelo,
  type Voo,
} from '@djboss/producao';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { obterAcesso } from '@/lib/sessao';
import { Valor } from '../../financeiro/componentes';
import { SeloEvento } from '../../eventos/componentes';
import {
  adicionarContatoAcao,
  adicionarItemAcao,
  marcarItemAcao,
  marcarProntaAcao,
  removerAnexoAcao,
  removerContatoAcao,
  removerItemAcao,
  restaurarPadraoAcao,
  revogarLinkAcao,
  salvarSecaoAcao,
} from '../acoes';
import { BotaoCopiar, EnviarAnexo, LinkDoGrupo, SeletorModelo } from '../cliente';

export const metadata: Metadata = { title: 'Ficha de produção' };

type Modelos = Partial<Record<TipoModelo, { id: string; nome: string; padrao: boolean }[]>>;

const OPCOES_STATUS = (Object.keys(NOMES_STATUS_CAMPO) as StatusCampo[]).map((s) => ({ valor: s, texto: NOMES_STATUS_CAMPO[s] }));

const COR_CAMPO: Record<StatusCampo, string> = {
  pendente: 'border-amarelo/70 bg-amarelo/10',
  confirmado: 'border-borda',
  nao_se_aplica: 'border-borda opacity-70',
};

const SELO_CAMPO: Record<StatusCampo, string> = {
  pendente: 'border-amarelo/60 bg-amarelo/10 text-amarelo',
  confirmado: 'border-verde/50 bg-verde/10 text-verde',
  nao_se_aplica: 'border-cinza/50 text-cinza',
};

function SeloCampo({ status }: { status: StatusCampo }) {
  return <span className={`inline-flex shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${SELO_CAMPO[status]}`}>{NOMES_STATUS_CAMPO[status]}</span>;
}

/** Rider e outros textos longos com padrão na Configuração: viram caixas próprias com "Restaurar padrão". */
const ehCaixa = (c: CampoDaFicha) => c.tipo === 'texto_longo' && !!c.padraoDe;

function temValor(c: CampoDaFicha): boolean {
  if (c.tipo === 'lista_voos') return lerVoos(c.valor).length > 0;
  if (c.tipo === 'lista_quartos') return lerQuartos(c.valor).length > 0;
  return !!c.valor?.trim();
}

/** Botão de WhatsApp, Waze ou site para o valor do campo. */
function BotaoDoCampo({ c }: { c: CampoDaFicha }) {
  if (!c.valor) return null;
  const l =
    c.tipo === 'endereco'
      ? { href: linkWaze(c.valor), texto: 'Abrir no Waze' }
      : c.tipo === 'telefone'
        ? { href: linkWhatsApp(c.valor), texto: 'WhatsApp' }
        : c.tipo === 'site'
          ? { href: linkSite(c.valor), texto: 'Abrir site' }
          : null;
  if (!l) return null;
  return (
    <a href={l.href} target="_blank" rel="noopener noreferrer" className="botao-secundario mt-1 inline-flex min-h-9 w-auto px-3 text-sm">
      {l.texto}
    </a>
  );
}

function valorLegivel(c: CampoDaFicha): string {
  if (!c.valor) return 'A confirmar';
  if (c.tipo === 'escolha') return c.opcoes?.find((o) => o.valor === c.valor)?.texto ?? c.valor;
  if (c.tipo === 'data') return dataBR(c.valor);
  if (c.tipo === 'telefone') return formatarTelefone(c.valor);
  return c.valor;
}

function EntradaDoCampo({ c }: { c: CampoDaFicha }) {
  const nome = `v_${c.chave}`;
  const valor = c.tipo === 'telefone' && c.valor ? formatarTelefone(c.valor) : (c.valor ?? '');
  if (c.tipo === 'texto_longo') {
    return <textarea id={nome} name={nome} defaultValue={valor} rows={3} className="campo py-2" placeholder={c.dica} />;
  }
  if (c.tipo === 'escolha') {
    return (
      <select id={nome} name={nome} defaultValue={valor || c.inicial || ''} className="campo">
        {!c.inicial && <option value="">Escolha…</option>}
        {c.opcoes?.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </select>
    );
  }
  const tipo = c.tipo === 'hora' ? 'time' : c.tipo === 'data' ? 'date' : c.tipo === 'telefone' ? 'tel' : 'text';
  return (
    <input
      id={nome}
      name={nome}
      type={tipo}
      defaultValue={valor}
      className="campo"
      placeholder={c.dica ?? (c.tipo === 'telefone' ? '(11) 98765-4321' : undefined)}
      inputMode={c.tipo === 'telefone' ? 'tel' : c.tipo === 'site' ? 'url' : undefined}
    />
  );
}

const VOO_VAZIO: Voo = { nome: '', origem: '', voo: '', codigo: '', cartao: '' };

/** Flight list do show: vem da Configuração; aqui entram voo, código de embarque e link do cartão. */
function TabelaVoos({ c }: { c: CampoDaFicha }) {
  const linhas = [...lerVoos(c.valor), VOO_VAZIO, VOO_VAZIO];
  return (
    <fieldset className="grid gap-2">
      <legend className="rotulo">{c.rotulo}</legend>
      <input type="hidden" name={`${c.chave}_linhas`} value={linhas.length} />
      {linhas.map((v, i) => (
        <div key={i} className="grid gap-2 rounded-xl border border-borda p-2 sm:grid-cols-2">
          {COLUNAS_VOO.map((col) => (
            <input
              key={col.chave}
              name={`${c.chave}_${i}_${col.chave}`}
              defaultValue={v[col.chave]}
              className={`campo ${col.chave === 'cartao' ? 'sm:col-span-2' : ''}`}
              placeholder={col.dica ? `${col.rotulo}: ${col.dica}` : col.rotulo}
              aria-label={`${col.rotulo}, linha ${i + 1}`}
              inputMode={col.chave === 'cartao' ? 'url' : undefined}
            />
          ))}
        </div>
      ))}
      <p className="ajuda">Linha em branco é ignorada. O link do cartão de embarque é opcional e precisa começar com https://.</p>
    </fieldset>
  );
}

/** Room list do show: vem da Configuração; cada show ajusta quem fica em cada quarto. */
function TabelaQuartos({ c }: { c: CampoDaFicha }) {
  const linhas = [...lerQuartos(c.valor), { tipo: '', hospedes: '' }, { tipo: '', hospedes: '' }];
  return (
    <fieldset className="grid gap-2">
      <legend className="rotulo">{c.rotulo}</legend>
      <input type="hidden" name={`${c.chave}_linhas`} value={linhas.length} />
      {linhas.map((q, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[10rem_1fr]">
          <select name={`${c.chave}_${i}_tipo`} defaultValue={q.tipo} className="campo" aria-label={`Quarto, linha ${i + 1}`}>
            <option value="">Quarto…</option>
            {TIPOS_DE_QUARTO.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.texto}
              </option>
            ))}
          </select>
          <input name={`${c.chave}_${i}_hospedes`} defaultValue={q.hospedes} className="campo" placeholder="Quem fica" aria-label={`Quem fica, linha ${i + 1}`} />
        </div>
      ))}
      <p className="ajuda">Linha em branco é ignorada.</p>
    </fieldset>
  );
}

/** Campo editável: obrigatório (horário, local, hotel) tem status próprio; os demais confirmam ao preencher. */
function CampoEditavel({ c }: { c: CampoDaFicha }) {
  if (c.tipo === 'lista_voos') return <TabelaVoos c={c} />;
  if (c.tipo === 'lista_quartos') return <TabelaQuartos c={c} />;
  if (c.obrigatorio) {
    return (
      <div className={`grid gap-2 rounded-xl border p-3 sm:grid-cols-[1fr_10rem] ${COR_CAMPO[c.status]}`}>
        <div>
          <label htmlFor={`v_${c.chave}`} className="rotulo">
            {c.rotulo} <span className="text-amarelo">(obrigatório)</span>
          </label>
          <EntradaDoCampo c={c} />
          <BotaoDoCampo c={c} />
        </div>
        <label className="block">
          <span className="rotulo">Status</span>
          <select name={`s_${c.chave}`} defaultValue={c.status} className="campo">
            {OPCOES_STATUS.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.texto}
              </option>
            ))}
          </select>
        </label>
      </div>
    );
  }
  return (
    <div>
      <label htmlFor={`v_${c.chave}`} className="rotulo">
        {c.rotulo}
      </label>
      <EntradaDoCampo c={c} />
      <BotaoDoCampo c={c} />
    </div>
  );
}

/** Campo só para leitura (quem não edita a ficha). */
function CampoLeitura({ c }: { c: CampoDaFicha }) {
  if (c.tipo === 'lista_voos') {
    return (
      <div className="rounded-xl border border-borda p-3">
        <p className="text-sm text-texto-suave">{c.rotulo}</p>
        <ul className="mt-1 grid gap-2">
          {lerVoos(c.valor).map((v, i) => (
            <li key={i}>
              <span className="font-semibold">
                {v.nome}
                {v.origem ? ` (${v.origem})` : ''}
              </span>
              {(v.voo || v.codigo) && (
                <span className="block text-sm">{[v.voo && `Voo: ${v.voo}`, v.codigo && `Código de embarque: ${v.codigo}`].filter(Boolean).join(' · ')}</span>
              )}
              {v.cartao && (
                <a href={v.cartao} target="_blank" rel="noopener noreferrer" className="botao-secundario mt-1 inline-flex min-h-9 w-auto px-3 text-sm">
                  Cartão de embarque
                </a>
              )}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (c.tipo === 'lista_quartos') {
    return (
      <div className="rounded-xl border border-borda p-3">
        <p className="text-sm text-texto-suave">{c.rotulo}</p>
        <ul className="mt-1 grid gap-1">
          {lerQuartos(c.valor).map((q, i) => (
            <li key={i}>
              <span className="font-semibold">{nomeDoQuarto(q.tipo)}:</span> {q.hospedes}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  const status = c.obrigatorio ? c.status : 'confirmado';
  return (
    <div className={`rounded-xl border p-3 ${COR_CAMPO[status]}`}>
      <p className="flex items-center justify-between gap-2 text-sm text-texto-suave">
        {c.rotulo} {c.obrigatorio && <SeloCampo status={c.status} />}
      </p>
      <p className="whitespace-pre-line font-semibold">{valorLegivel(c)}</p>
      <BotaoDoCampo c={c} />
    </div>
  );
}

/** Rider em caixa própria: texto do show, salvar e restaurar o padrão da Configuração. */
function CaixaTexto({ f, s, c, modelos }: { f: FichaCompleta; s: SecaoDaFicha; c: CampoDaFicha; modelos: Modelos }) {
  if (!f.podeEditar) {
    return (
      <div className="flex flex-col rounded-xl border border-borda p-3">
        <h3 className="font-bold">{c.rotulo}</h3>
        <p className="mt-1 whitespace-pre-line text-sm">{c.valor || 'Sem texto.'}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-borda p-3">
      <Formulario acao={salvarSecaoAcao} rotulo={`Salvar ${c.rotulo.toLowerCase()}`} variante="secundario" limparAoSalvar={false} className="grid gap-2">
        <input type="hidden" name="eventoId" value={f.eventoId} />
        <input type="hidden" name="tipo" value={s.tipo} />
        <label htmlFor={`v_${c.chave}`} className="font-bold">
          {c.rotulo}
        </label>
        <textarea id={`v_${c.chave}`} name={`v_${c.chave}`} defaultValue={c.valor ?? ''} rows={12} className="campo py-2 text-sm" />
      </Formulario>
      <Formulario acao={restaurarPadraoAcao} rotulo="Restaurar padrão" rotuloEnviando="Restaurando…" variante="secundario" limparAoSalvar={false}>
        <input type="hidden" name="eventoId" value={f.eventoId} />
        <input type="hidden" name="tipo" value={s.tipo} />
        <input type="hidden" name="chave" value={c.chave} />
      </Formulario>
      <p className="ajuda">Restaurar troca o texto deste show pelo modelo padrão.</p>
      <SeletorModelo eventoId={f.eventoId} tipo={s.tipo} chave={c.chave} modelos={modelos[c.padraoDe as TipoModelo] ?? []} temConteudo={temValor(c)} />
    </div>
  );
}

/** Seção como cartão: status da seção, campos, contatos, checklist, anexos, observações e responsável. */
function CartaoSecao({ f, s, pessoas, minuta, modelos }: { f: FichaCompleta; s: SecaoDaFicha; pessoas: { id: string; nome: string }[]; minuta: string | null; modelos: Modelos }) {
  const editar = f.podeEditar;
  const pendentes = s.status === 'nao_se_aplica' ? 0 : s.campos.filter((c) => c.obrigatorio && c.status === 'pendente').length;
  const feitos = s.checklist.filter((i) => i.feito).length;
  const temContatos = s.tipo === 'contatos' || s.tipo === 'emergencia';
  const valores = valoresDaSecao(s);
  const caixas = s.campos.filter(ehCaixa);
  const campos = s.campos.filter((c) => !ehCaixa(c));
  const borda = pendentes ? 'border-l-amarelo' : s.status === 'confirmado' ? 'border-l-verde' : s.status === 'nao_se_aplica' ? 'border-l-cinza' : 'border-l-borda';

  return (
    <section className={`painel border-l-4 ${borda} ${caixas.length ? 'lg:col-span-2' : ''}`} aria-labelledby={`secao-${s.tipo}`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`secao-${s.tipo}`} className="text-lg font-bold">
          {s.titulo}
        </h2>
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <SeloCampo status={s.status} />
          {pendentes > 0 && <span className="font-semibold text-amarelo">{pendentes === 1 ? '1 obrigatório pendente' : `${pendentes} obrigatórios pendentes`}</span>}
          {s.checklist.length > 0 && (
            <span className="text-texto-suave">
              checklist {feitos}/{s.checklist.length}
            </span>
          )}
        </p>
      </header>
      {s.tipo === 'emergencia' && <p className="ajuda">Só para controle interno: não vai para o PDF do grupo.</p>}
      {s.responsavelNome && <p className="ajuda">Responsável: {s.responsavelNome}</p>}

      {/* Riders: três caixas do mesmo tamanho */}
      {caixas.length > 0 && (
        <div className="mt-3 grid items-stretch gap-3 md:grid-cols-3">
          {caixas.map((c) => (
            <CaixaTexto key={c.chave} f={f} s={s} c={c} modelos={modelos} />
          ))}
        </div>
      )}

      {/* Campos, status da seção, responsável e observações */}
      {editar && campos.filter((c) => c.padraoDe && (c.tipo === 'lista_voos' || c.tipo === 'lista_quartos')).map((c) => (
        <div key={c.chave} className="mt-3 rounded-xl border border-borda p-3">
          <p className="font-bold">{c.rotulo}</p>
          <SeletorModelo eventoId={f.eventoId} tipo={s.tipo} chave={c.chave} modelos={modelos[c.padraoDe as TipoModelo] ?? []} temConteudo={temValor(c)} />
        </div>
      ))}
      {editar ? (
        <Formulario
          acao={salvarSecaoAcao}
          rotulo="Salvar seção"
          variante="secundario"
          limparAoSalvar={false}
          className={`mt-3 grid gap-3 ${s.tipo === 'transporte' ? 'ficha-transporte' : ''}`}
        >
          <input type="hidden" name="eventoId" value={f.eventoId} />
          <input type="hidden" name="tipo" value={s.tipo} />
          {campos.map((c) => (
            <div key={c.chave} className={`grid gap-2 ${c.soSe ? 'so-aereo' : ''}`}>
              {c.bloco && <h3 className="mt-2 font-bold">{c.bloco}</h3>}
              <CampoEditavel c={c} />
            </div>
          ))}
          <div className="grid gap-3 sm:grid-cols-2">
            <Escolha rotulo="Status da seção" nome="status" defaultValue={s.status} opcoes={OPCOES_STATUS} />
            <Escolha
              rotulo="Responsável pela seção"
              nome="responsavelId"
              defaultValue={s.responsavelId ?? ''}
              opcoes={[{ valor: '', texto: 'Ninguém definido' }, ...pessoas.map((p) => ({ valor: p.id, texto: p.nome }))]}
            />
          </div>
          <label className="block">
            <span className="rotulo">{campos.length ? 'Observações da seção' : 'Observações'}</span>
            <textarea name="observacoes" defaultValue={s.observacoes ?? ''} rows={campos.length ? 2 : 3} className="campo py-2" />
          </label>
        </Formulario>
      ) : (
        <>
          {campos.length > 0 && (
            <div className="mt-3 grid gap-2">
              {campos
                .filter((c) => campoVisivel(c, valores) && (c.obrigatorio || temValor(c)))
                .map((c) => (
                  <div key={c.chave}>
                    {c.bloco && <h3 className="mb-1 mt-2 font-bold">{c.bloco}</h3>}
                    <CampoLeitura c={c} />
                  </div>
                ))}
            </div>
          )}
          {s.observacoes && <p className="mt-3 whitespace-pre-line">{s.observacoes}</p>}
        </>
      )}

      {/* Contatos com WhatsApp */}
      {temContatos && (
        <div className="mt-4">
          <h3 className="font-bold">Contatos</h3>
          {s.contatos.length === 0 ? (
            <p className="ajuda">Nenhum contato ainda.</p>
          ) : (
            <ul className="mt-2 grid gap-2">
              {s.contatos.map((ct) => (
                <li key={ct.id} className="rounded-xl border border-borda p-3">
                  <p>
                    <span className="text-sm text-texto-suave">{ct.funcao}</span>
                    <span className="block font-semibold">{ct.nome}</span>
                    {ct.telefone && <span className="block text-sm">{formatarTelefone(ct.telefone)}</span>}
                  </p>
                  <div className="mt-2 flex flex-wrap items-start gap-2">
                    {ct.telefone && (
                      <a href={linkWhatsApp(ct.telefone)} target="_blank" rel="noopener noreferrer" className="botao-secundario inline-flex min-h-9 w-auto px-3 text-sm">
                        WhatsApp
                      </a>
                    )}
                    {editar && (
                      <Formulario acao={removerContatoAcao} rotulo="Remover" rotuloEnviando="Removendo…" variante="secundario" limparAoSalvar={false} className="flex items-start">
                        <input type="hidden" name="id" value={ct.id} />
                      </Formulario>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {editar && (
            <details className="mt-3">
              <summary className="cursor-pointer font-semibold">Adicionar contato</summary>
              <Formulario acao={adicionarContatoAcao} rotulo="Adicionar contato" className="mt-3 grid gap-3 sm:grid-cols-2">
                <input type="hidden" name="eventoId" value={f.eventoId} />
                <input type="hidden" name="tipo" value={s.tipo} />
                {s.tipo === 'contatos' ? (
                  <Escolha rotulo="Função" nome="funcao" opcoes={FUNCOES_CONTATO.map((x) => ({ valor: x, texto: x }))} />
                ) : (
                  <Campo rotulo="Quem é" nome="funcao" required placeholder="Ex.: Hospital, segurança, bombeiros" />
                )}
                <Campo rotulo="Nome" nome="nome" required />
                <Campo rotulo="Telefone (WhatsApp)" nome="telefone" type="tel" inputMode="tel" placeholder="(11) 98765-4321" />
              </Formulario>
            </details>
          )}
        </div>
      )}

      {s.tipo === 'observacoes' && (
        <p className="ajuda mt-3">
          Última alteração: {dataHora(f.alteradoEm)}, por {f.alteradoPorNome}.
        </p>
      )}

      {/* Minuta de hotel */}
      {minuta && (
        <details className="mt-4 rounded-xl border border-borda p-3">
          <summary className="cursor-pointer font-semibold">Minuta de hotel (pedido de reserva)</summary>
          <p className="ajuda mt-2">Texto pronto com datas, quartos e equipe. Confira e envie ao hotel.</p>
          <textarea readOnly value={minuta} rows={14} className="campo mt-2 py-2 font-mono text-sm" aria-label="Texto da minuta de hotel" />
          <div className="mt-2">
            <BotaoCopiar texto={minuta} rotulo="Copiar minuta" />
          </div>
        </details>
      )}

      {/* Checklist */}
      {(s.checklist.length > 0 || editar) && (
        <div className="mt-4">
          <h3 className="font-bold">Checklist</h3>
          {s.checklist.length > 0 && (
            <ul className="mt-2 grid gap-1">
              {s.checklist.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-1 py-1">
                  {editar ? (
                    <Formulario acao={marcarItemAcao} rotulo={i.feito ? '☑' : '☐'} rotuloEnviando="…" variante="secundario" limparAoSalvar={false} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={i.id} />
                      <input type="hidden" name="feito" value={i.feito ? 'nao' : 'sim'} />
                    </Formulario>
                  ) : null}
                  <span className={`min-w-0 flex-1 ${i.feito ? 'text-texto-suave line-through' : ''}`}>
                    {editar ? '' : i.feito ? '☑ ' : '☐ '}
                    {i.texto}
                    {i.feito && i.feitoPorNome && <span className="ml-1 text-xs text-texto-suave no-underline">({i.feitoPorNome})</span>}
                  </span>
                  {editar && (
                    <Formulario acao={removerItemAcao} rotulo="Remover" rotuloEnviando="…" variante="secundario" limparAoSalvar={false} className="flex items-center">
                      <input type="hidden" name="id" value={i.id} />
                    </Formulario>
                  )}
                </li>
              ))}
            </ul>
          )}
          {editar && (
            <Formulario acao={adicionarItemAcao} rotulo="Adicionar item" variante="secundario" className="mt-2 grid gap-2">
              <input type="hidden" name="eventoId" value={f.eventoId} />
              <input type="hidden" name="tipo" value={s.tipo} />
              <Campo rotulo="Novo item" nome="texto" required placeholder="Ex.: confirmar horário com o motorista" />
            </Formulario>
          )}
        </div>
      )}

      {/* Anexos */}
      {(s.anexos.length > 0 || editar) && (
        <div className="mt-4">
          <h3 className="font-bold">Anexos</h3>
          {s.anexos.length > 0 && (
            <ul className="mt-2 grid gap-1">
              {s.anexos.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2">
                  <a href={`/producao/anexo/${x.id}`} target="_blank" rel="noopener" className="min-w-0 truncate font-semibold underline">
                    {x.nomeArquivo}
                  </a>
                  {editar && (
                    <Formulario acao={removerAnexoAcao} rotulo="Remover" rotuloEnviando="…" variante="secundario" limparAoSalvar={false} className="flex items-center">
                      <input type="hidden" name="id" value={x.id} />
                    </Formulario>
                  )}
                </li>
              ))}
            </ul>
          )}
          {editar && (
            <div className="mt-2">
              <EnviarAnexo eventoId={f.eventoId} tipo={s.tipo} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default async function PaginaFicha({ params }: { params: Promise<{ eventoId: string }> }) {
  const acesso = await obterAcesso();
  const { eventoId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(eventoId)) notFound();
  let f: FichaCompleta;
  try {
    f = await abrirFicha(db(), acesso, eventoId);
  } catch (e) {
    if (e instanceof AcessoNegado || (e instanceof Error && /não encontrado/i.test(e.message))) notFound();
    throw e;
  }
  const pessoas = f.podeEditar ? await pessoasDoSistema(db(), acesso) : [];
  const modelos: Modelos = f.podeEditar ? await listarTodosOsModelos(db(), acesso) : {};
  const minuta = await minutaDoShow(db(), acesso, eventoId);
  const podeDocx = f.podeEditar || tem(acesso, 'financeiro', 'ver');
  const doc = f.documento;
  const linkAtivo = doc && !doc.revogado && doc.expiraEm > new Date();
  const local = [f.show.local, `${f.show.cidade}${f.show.uf ? `/${f.show.uf}` : ''}`].filter(Boolean).join(' · ');

  return (
    <>
      <p className="mb-2 flex flex-wrap gap-x-4">
        {tem(acesso, 'producao', 'ver') && (
          <Link href="/producao" className="text-sm font-semibold text-texto-suave hover:underline">
            ‹ Produção
          </Link>
        )}
        <Link href={`/eventos/${eventoId}`} className="text-sm font-semibold text-texto-suave hover:underline">
          Ver o show na agenda
        </Link>
      </p>
      <CabecalhoPagina
        titulo={`Ficha: ${f.show.nome}`}
        ajuda={
          f.podeEditar
            ? 'Preencha cada seção e marque o status dela. Campo preenchido já conta como confirmado; só horário, local e hotel têm status próprio e contam como pendência.'
            : 'Ficha só para consulta.'
        }
      />

      {/* Cabeçalho da ficha */}
      <section className="painel mb-4 grid gap-4 md:grid-cols-[1fr_auto]" aria-label="Cabeçalho da ficha">
        <div>
          <p className="mb-2">
            <Image src="/marca/logo-preto.png" alt={f.nomeExibicao} width={1200} height={311} className="logo-tema-claro h-8 w-auto" priority />
            <Image src="/marca/logo-branco.png" alt={f.nomeExibicao} width={1200} height={311} className="logo-tema-escuro h-8 w-auto" />
          </p>
          <p className="text-lg font-bold">{f.show.nome}</p>
          <p className="text-texto-suave">
            {dataBR(f.show.data)}
            {f.show.inicio ? ` · ${f.show.inicio}${f.show.fim ? `–${f.show.fim}` : ''}` : ''} · {local}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <SeloEvento status={f.show.status} />
            <span
              className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${f.status === 'pronta' ? 'border-verde/50 bg-verde/10 text-verde' : 'border-borda text-texto-suave'}`}
            >
              {f.status === 'pronta' ? 'Ficha pronta' : 'Em edição'}
            </span>
            {f.cacheCentavos != null && (
              <span className="text-sm">
                Cachê (versão interna): <Valor centavos={f.cacheCentavos} className="font-semibold" />
              </span>
            )}
          </div>
        </div>
        <div className={`rounded-2xl border-2 px-5 py-3 text-center ${f.pendentes ? 'border-amarelo/70 bg-amarelo/10' : 'border-verde/60 bg-verde/10'}`}>
          <p className={`text-4xl font-black ${f.pendentes ? 'text-amarelo' : 'text-verde'}`}>{f.pendentes}</p>
          <p className="text-sm font-semibold">{f.pendentes === 1 ? 'pendente' : 'pendentes'}</p>
          <p className="text-xs text-texto-suave">horário, local e hotel</p>
        </div>
      </section>

      {/* Documentos */}
      {(f.podeEditar || doc || podeDocx) && (
        <section className="painel mb-4 grid gap-4 lg:grid-cols-2" aria-label="Documentos">
          <div>
            <h2 className="text-lg font-bold">PDF para o grupo</h2>
            <p className="ajuda">Versão do grupo: sem cachê, sem valores e sem a Emergência. O link vale até 7 dias depois do show.</p>
            {doc ? (
              <div className="mt-2 grid gap-2">
                <p className="text-sm">
                  Versão {doc.versao}, gerada em {dataHora(doc.geradoEm)}.{' '}
                  {linkAtivo ? `Link vale até ${dataHora(new Date(doc.expiraEm.getTime() - 60_000))}.` : doc.revogado ? 'Link desligado.' : 'Link vencido.'}
                </p>
                {doc.desatualizado && (
                  <p role="status" className="rounded-xl border-2 border-amarelo/70 bg-amarelo/10 p-2 text-sm font-semibold">
                    A ficha mudou depois deste PDF. Marque como pronta de novo para o grupo receber a versão atual.
                  </p>
                )}
                {linkAtivo && <LinkDoGrupo caminho={`/ficha-grupo/${doc.token}`} />}
              </div>
            ) : (
              <p className="mt-2 text-sm">Ainda não gerado.</p>
            )}
            {f.podeEditar && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Formulario acao={marcarProntaAcao} rotulo={doc ? 'Marcar como pronta e gerar nova versão' : 'Marcar como pronta e gerar PDF'} rotuloEnviando="Gerando o PDF…" limparAoSalvar={false}>
                  <input type="hidden" name="eventoId" value={eventoId} />
                </Formulario>
                {linkAtivo && (
                  <Formulario acao={revogarLinkAcao} rotulo="Desligar link" rotuloEnviando="Desligando…" variante="perigo" limparAoSalvar={false}>
                    <input type="hidden" name="eventoId" value={eventoId} />
                  </Formulario>
                )}
              </div>
            )}
            {f.podeEditar && f.pendentes > 0 && <p className="ajuda mt-1">Obrigatórios pendentes saem no PDF como “a confirmar”.</p>}
          </div>
          {podeDocx && (
            <div>
              <h2 className="text-lg font-bold">Arquivo editável (.docx)</h2>
              <p className="ajuda">
                Só para uso interno: tem a Emergência e os telefones de terceiros{f.cacheCentavos != null ? ' e o cachê' : ''}. Nunca envie ao grupo; para o grupo, use o link do PDF.
              </p>
              <a href={`/producao/${eventoId}/docx`} className="botao-secundario mt-2 w-full sm:w-auto">
                Baixar .docx
              </a>
            </div>
          )}
        </section>
      )}

      {/* Seções na ordem do PDF */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {f.secoes.map((s) => (
          <CartaoSecao key={s.tipo} f={f} s={s} pessoas={pessoas} minuta={s.tipo === 'hospedagem' ? minuta : null} modelos={modelos} />
        ))}
      </div>
    </>
  );
}
