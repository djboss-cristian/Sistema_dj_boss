import type { Metadata } from 'next';
import { percentualDeBp } from '@djboss/eventos';
import Link from 'next/link';
import { DIA_PADRAO, itensDeConfiguracao, itensPorSecao, type ItemConfiguracao } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataHora, ehAdministrador, previaZerarDados } from '@djboss/core';
import { modeloDeContratoAtivo } from '@djboss/crm';
import { listarTodosOsModelos } from '@djboss/producao';
import { enviarModeloContratoAcao } from '../crm/acoes-venda';
import { valorParaCampo } from '@/lib/formatar';
import { exigirAdministradorOu404 } from '@/lib/sessao';
import { salvarConfiguracaoAcao, zerarDadosAcao } from './acoes';
import { ModelosDeDocumento } from './modelos';

/** Itens que agora são editados como modelos de documento (a linha antiga fica no banco, só para consulta). */
const CHAVES_DE_MODELO = ['rider_camarim', 'rider_tecnico', 'rider_efeitos', 'room_list', 'flight_list'];

export const metadata: Metadata = { title: 'Configuração' };

export default async function PaginaConfiguracao({ searchParams }: { searchParams: Promise<{ secao?: string }> }) {
  const acesso = await exigirAdministradorOu404();
  const { secao: pedida } = await searchParams;
  const itens = (await itensDeConfiguracao(db(), acesso)).filter((i) => !CHAVES_DE_MODELO.includes(i.chave));
  const grupos = itensPorSecao(itens);
  const atual = grupos.find((g) => g.secao === pedida) ?? grupos[0]!;
  const faltam = itens.filter((i) => i.status === 'a_preencher').length;
  const faltamNaSecao = (g: (typeof grupos)[number]) => g.itens.filter((i) => i.status === 'a_preencher').length;
  const modelo = ehAdministrador(acesso) && atual.secao === 'documentos' ? await modeloDeContratoAtivo(db()) : null;
  const ehDocumentos = atual.secao === 'documentos';
  const modelosDeDocumento = ehDocumentos ? await listarTodosOsModelos(db(), acesso) : null;
  const previaZerar = ehAdministrador(acesso) ? (await previaZerarDados(db(), acesso)).filter((p) => p.registros > 0) : [];
  const totalZerar = previaZerar.reduce((s, p) => s + p.registros, 0);

  return (
    <>
      <CabecalhoPagina
        titulo="Configuração"
        ajuda="Valores que você preenche sem mexer no sistema. Contas fixas como internet e contador ficam em Financeiro, em despesas fixas."
      />
      <p className={`mb-4 font-semibold ${faltam ? 'text-amarelo' : 'text-verde'}`}>
        {faltam === 0 ? 'Tudo preenchido.' : faltam === 1 ? '1 item a preencher.' : `${faltam} itens a preencher.`}
      </p>
      <div className="lg:grid lg:grid-cols-[14rem_1fr] lg:gap-6">
        <form method="get" className="mb-4 lg:hidden">
          <label className="block">
            <span className="rotulo">Seção</span>
            <select name="secao" defaultValue={atual.secao} className="campo" aria-label="Seção da configuração">
              {grupos.map((g) => (
                <option key={g.secao} value={g.secao}>
                  {g.titulo}
                  {faltamNaSecao(g) ? ` (${faltamNaSecao(g)} a preencher)` : ''}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="botao-secundario mt-2">
            Abrir seção
          </button>
        </form>
        <nav aria-label="Seções da configuração" className="hidden lg:block">
          <ul className="sticky top-6 grid gap-1">
            {grupos.map((g) => (
              <li key={g.secao}>
                <Link
                  href={`/configuracao?secao=${g.secao}`}
                  aria-current={g.secao === atual.secao ? 'page' : undefined}
                  className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-superficie-2 ${g.secao === atual.secao ? 'bg-superficie-2 text-texto' : 'text-texto-suave'}`}
                >
                  <span>{g.titulo}</span>
                  {faltamNaSecao(g) > 0 && <span className="text-xs text-amarelo">{faltamNaSecao(g)}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0">
          <h2 className="mb-3 text-xl font-bold">{atual.titulo}</h2>
          {ehDocumentos && ehAdministrador(acesso) && (
            <section id="modelo-contrato" className={`painel mb-4 ${modelo ? '' : 'border-amarelo/60'}`} aria-labelledby="t-modelo">
              <div className="flex items-baseline justify-between gap-3">
                <h3 id="t-modelo" className="text-lg font-bold">
                  Modelo de contrato
                </h3>
                <span className={`shrink-0 text-xs font-semibold ${modelo ? 'text-verde' : 'text-amarelo'}`}>{modelo ? 'Enviado' : 'A enviar'}</span>
              </div>
              <p className="ajuda mt-1">
                Arquivo .docx do Word. Onde o contrato deve trazer os dados do show, escreva os campos entre chaves: {'{contratante}'}, {'{data}'},{' '}
                {'{cidade}'}, {'{valor}'}, {'{forma_de_pagamento}'} e {'{parcelas}'}. Sem modelo, o sistema avisa e não gera contrato.
              </p>
              {modelo && (
                <p className="mt-2 text-sm">
                  Em uso: <span className="font-semibold">{modelo.nomeArquivo}</span> · enviado em {dataHora(modelo.enviadoEm)}
                </p>
              )}
              <Formulario acao={enviarModeloContratoAcao} rotulo={modelo ? 'Trocar o modelo' : 'Enviar modelo'} rotuloEnviando="Enviando…" variante="secundario" className="mt-3 grid gap-3">
                <label className="block">
                  <span className="rotulo">Arquivo do modelo (.docx, até 5 MB)</span>
                  <input
                    type="file"
                    name="modelo"
                    required
                    accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="campo py-2"
                  />
                </label>
              </Formulario>
              {modelo && <p className="ajuda">Ao trocar, os contratos já gerados continuam guardados como estavam.</p>}
            </section>
          )}
          {modelosDeDocumento && <ModelosDeDocumento modelos={modelosDeDocumento} />}
          <ul className="grid gap-3 md:grid-cols-2">
            {atual.itens.map((i) => (
              <li key={i.chave} className={`painel ${i.status === 'a_preencher' ? 'border-amarelo/60' : ''}`}>
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-lg font-bold">{i.rotulo}</h3>
                  <span className={`shrink-0 text-xs font-semibold ${i.status === 'a_preencher' ? 'text-amarelo' : 'text-verde'}`}>
                    {i.status === 'a_preencher' ? 'A preencher' : 'Preenchido'}
                  </span>
                </div>
                {i.definicao.ajuda && <p className="ajuda mt-1">{i.definicao.ajuda}</p>}
                {i.definicao.tipo === 'valor_mensal' && i.definicao.referencia && <p className="ajuda mt-1">{i.definicao.referencia}</p>}
                <Formulario acao={salvarConfiguracaoAcao} rotulo="Salvar" variante="secundario" limparAoSalvar={false} className="mt-3 grid gap-3">
                  <input type="hidden" name="chave" value={i.chave} />
                  <CamposDoItem item={i} />
                </Formulario>
                {i.atualizadoEm && <p className="ajuda">Alterado em {dataHora(i.atualizadoEm)}.</p>}
              </li>
            ))}
          </ul>
          {ehAdministrador(acesso) && (
            <section id="zerar-dados" className="painel mt-4 border-vermelho/50" aria-labelledby="t-zerar">
              <h3 id="t-zerar" className="text-lg font-bold">
                Zerar dados
              </h3>
              <p className="ajuda mt-1">
                Começar do zero: apaga lançamentos, shows, clientes, produção, modelos e movimentos bancários. Mantém usuários, pessoas, caixas, contas,
                cartões, categorias e configuração. Não tem como desfazer.
              </p>
              {previaZerar.length > 0 && (
                <p className="mt-2 text-sm">
                  Sai agora: {previaZerar.slice(0, 8).map((p) => `${p.registros} em ${p.tabela}`).join(', ')}
                  {previaZerar.length > 8 ? ` e mais ${previaZerar.length - 8} tabelas` : ''} · total {totalZerar} registros.
                </p>
              )}
              <Formulario acao={zerarDadosAcao} rotulo="Zerar dados" rotuloEnviando="Zerando…" variante="perigo" className="mt-3 grid gap-3">
                <label className="block">
                  <span className="rotulo">Para confirmar, escreva ZERAR</span>
                  <input name="confirmacao" autoComplete="off" className="campo" />
                </label>
              </Formulario>
            </section>
          )}
          {atual.secao === 'financeiro' && (
            <p className="ajuda mt-4">
              Saldos de abertura, parcelas já recebidas e a fatura anterior ficam em{' '}
              <Link href="/configuracao/inicio" className="underline">Início do controle</Link>. Contas, cartões e categorias ficam em{' '}
              <Link href="/financeiro" className="underline">Financeiro</Link>.
            </p>
          )}
        </div>
      </div>
    </>
  );
}

function CamposDoItem({ item }: { item: ItemConfiguracao }) {
  const d = item.definicao;
  if (d.tipo === 'escolha') {
    return (
      <Escolha
        rotulo="Opção"
        nome="valor"
        defaultValue={typeof item.valor === 'string' ? item.valor : ''}
        opcoes={[...(item.valor ? [] : [{ valor: '', texto: 'Escolha…' }]), ...d.opcoes]}
        required
      />
    );
  }
  if (d.tipo === 'texto') {
    return <Campo rotulo="Texto" nome="valor" defaultValue={typeof item.valor === 'string' ? item.valor : ''} required />;
  }
  if (d.tipo === 'texto_longo') {
    return (
      <label className="block">
        <span className="rotulo">Texto padrão</span>
        <textarea name="valor" defaultValue={typeof item.valor === 'string' ? item.valor : ''} rows={8} required className="campo py-2" />
      </label>
    );
  }
  if (d.tipo === 'lista') {
    const linhas = [...(Array.isArray(item.valor) ? (item.valor as Record<string, string>[]) : []), {}, {}];
    return (
      <fieldset className="grid gap-2">
        <legend className="rotulo">Linhas (deixe em branco para não usar)</legend>
        <input type="hidden" name="linhas" value={linhas.length} />
        {linhas.map((l, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[10rem_1fr]">
            {d.colunas.map((col) =>
              col.opcoes ? (
                <select key={col.chave} name={`l_${i}_${col.chave}`} defaultValue={l[col.chave] ?? ''} className="campo" aria-label={`${col.rotulo}, linha ${i + 1}`}>
                  <option value="">{col.rotulo}…</option>
                  {col.opcoes.map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.texto}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  key={col.chave}
                  name={`l_${i}_${col.chave}`}
                  defaultValue={l[col.chave] ?? ''}
                  className="campo"
                  placeholder={col.dica ?? col.rotulo}
                  aria-label={`${col.rotulo}, linha ${i + 1}`}
                />
              ),
            )}
          </div>
        ))}
      </fieldset>
    );
  }
  if (d.tipo === 'valor_mensal') {
    const v = (item.valor ?? {}) as { valorCentavos?: number | null; dia?: number };
    return (
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <Campo rotulo="Valor por mês (R$)" nome="valor" inputMode="decimal" placeholder="0,00" defaultValue={valorParaCampo(v.valorCentavos)} />
        <Campo rotulo="Vence dia" nome="dia" type="number" min={1} max={31} defaultValue={v.dia ?? DIA_PADRAO} required />
      </div>
    );
  }
  if (d.tipo === 'bp') {
    return (
      <Campo
        rotulo="Percentual (%)"
        nome="valor"
        inputMode="decimal"
        defaultValue={String((typeof item.valor === 'number' ? item.valor : d.padrao) / 100).replace('.', ',')}
        required
      />
    );
  }
  if (d.tipo === 'texto_opcional') {
    return d.formato === 'data' ? (
      <Campo rotulo="Data (em branco: desde sempre)" nome="valor" type="date" defaultValue={typeof item.valor === 'string' ? item.valor : ''} />
    ) : (
      <Campo rotulo="Texto" nome="valor" placeholder={d.dica} defaultValue={typeof item.valor === 'string' ? item.valor : ''} />
    );
  }
  if (d.tipo === 'numero') {
    return (
      <Campo
        rotulo={`Quantidade (${d.unidade})`}
        nome="valor"
        type="number"
        min={d.min}
        max={d.max}
        step={1}
        defaultValue={typeof item.valor === 'number' ? item.valor : d.padrao}
        required
      />
    );
  }
  if (d.tipo === 'dinheiro_opcional') {
    return (
      <Campo
        rotulo="Valor (R$)"
        nome="valor"
        inputMode="decimal"
        placeholder={d.dica ?? 'Em branco: sem valor'}
        defaultValue={typeof item.valor === 'number' ? valorParaCampo(item.valor) : ''}
      />
    );
  }
  if (d.tipo === 'chances') {
    const v = (item.valor ?? d.padrao) as { lead: number; qualificado: number; proposta: number; negociacao: number };
    const pct = (bp: number) => String(bp / 100).replace('.', ',');
    return (
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Lead (%)" nome="chance_lead" inputMode="decimal" defaultValue={pct(v.lead)} required />
        <Campo rotulo="Qualificado (%)" nome="chance_qualificado" inputMode="decimal" defaultValue={pct(v.qualificado)} required />
        <Campo rotulo="Proposta (%)" nome="chance_proposta" inputMode="decimal" defaultValue={pct(v.proposta)} required />
        <Campo rotulo="Negociação (%)" nome="chance_negociacao" inputMode="decimal" defaultValue={pct(v.negociacao)} required />
      </div>
    );
  }
  if (d.tipo === 'percentual') {
    const v = (item.valor ?? {}) as { aliquotaBp?: number | null };
    return (
      <Campo
        rotulo="Percentual"
        nome="valor"
        inputMode="decimal"
        placeholder="Em branco: não calcula"
        defaultValue={v.aliquotaBp == null ? '' : percentualDeBp(v.aliquotaBp)}
      />
    );
  }
  const m = item.valor as { boaBp: number; ressalvaBp: number };
  return (
    <div className="grid grid-cols-2 gap-3">
      <Campo rotulo="Vale a pena a partir de (%)" nome="boa" inputMode="decimal" defaultValue={String(m.boaBp / 100)} required />
      <Campo rotulo="Com ressalva a partir de (%)" nome="ressalva" inputMode="decimal" defaultValue={String(m.ressalvaBp / 100)} required />
    </div>
  );
}
