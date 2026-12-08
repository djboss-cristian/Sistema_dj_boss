import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  candidatosParaCupom,
  escopoDoTipoCaixa,
  FORMAS_PAGAMENTO,
  hojeEmSaoPaulo,
  listarCaixas,
  listarCartoes,
  listarCategorias,
  listarCentrosCusto,
  listarContas,
  NOMES_FORMA,
  obterLancamento,
  pessoasParaPagoPor,
  sugestaoDoCupom,
  type Candidato,
} from '@djboss/financeiro';
import { showsParaLancamento } from '@djboss/eventos';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { valorParaCampo } from '@/lib/formatar';
import { exigirModulo } from '@/lib/sessao';
import { FormularioCupom, type CandidatoTela } from './formulario';

export const metadata: Metadata = { title: 'Confirmar cupom' };

const SITUACAO: Record<string, string> = {
  confirmado: 'Este cupom já foi confirmado.',
  descartado: 'Este cupom foi descartado.',
};

export default async function PaginaConfirmarCupom({ params }: { params: Promise<{ id: string }> }) {
  const acesso = await exigirModulo('financeiro', 'editar');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const s = await sugestaoDoCupom(db(), acesso, id).catch((e: unknown) => {
    if (e instanceof Error && e.message === 'Cupom não encontrado.') notFound();
    throw e;
  });
  const voltar = (
    <p className="mb-2">
      <Link href="/financeiro/cupons" className="text-sm font-semibold text-texto-suave hover:underline">
        ‹ Para confirmar
      </Link>
    </p>
  );
  if (s.situacao !== 'para_confirmar') {
    return (
      <>
        {voltar}
        <CabecalhoPagina titulo="Cupom" />
        <p className="painel max-w-prose font-semibold">{SITUACAO[s.situacao] ?? 'Este cupom não está para confirmar.'}</p>
      </>
    );
  }

  const hoje = hojeEmSaoPaulo();
  const [caixas, contas, cartoes, categorias, shows, centros, pessoas] = await Promise.all([
    listarCaixas(db(), acesso),
    listarContas(db(), acesso),
    listarCartoes(db(), acesso),
    listarCategorias(db(), acesso),
    showsParaLancamento(db(), acesso, hoje),
    listarCentrosCusto(db(), acesso),
    pessoasParaPagoPor(db(), acesso),
  ]);

  // "Já existe um lançamento parecido": despesas vindas da fatura ou do banco. Cupom marcado "não juntar" só lança separado.
  let candidatos: CandidatoTela[] = [];
  if (!s.naoJuntar && s.valorTotalCentavos !== null && s.data) {
    const c = await candidatosParaCupom(db(), {
      valorCentavos: s.valorTotalCentavos,
      data: s.data,
      cartaoId: s.cartaoId,
      contaId: s.contaId,
      ignorarCupomId: s.cupomId,
    });
    // O caixa do lançamento que já existe: ao juntar, o cupom fica nele (e nas categorias dele).
    const caixaDe = async (x: Candidato) => (await obterLancamento(db(), acesso, x.lancamentoIds[0]!, hoje)).caixaId;
    const tela = async (x: Candidato, exato: boolean): Promise<CandidatoTela> => ({
      chave: x.lancamentoIds.join(','),
      lancamentoIds: x.lancamentoIds,
      descricao: x.descricao,
      valorCentavos: x.valorCentavos,
      data: x.data,
      exato,
      caixaId: await caixaDe(x),
    });
    candidatos = await Promise.all([...c.exatos.map((x) => tela(x, true)), ...c.parecidos.map((x) => tela(x, false))]);
  }

  const caixaPj = caixas.find((c) => c.tipo === 'operacional_pj') ?? caixas[0];
  const grupos = s.grupos.length
    ? s.grupos.map((g) => ({ categoriaId: g.categoriaId ?? '', valor: valorParaCampo(g.valorCentavos), dica: g.descricao }))
    : [{ categoriaId: '', valor: valorParaCampo(s.valorTotalCentavos), dica: '' }];

  return (
    <>
      {voltar}
      <CabecalhoPagina
        titulo="Confirmar cupom"
        ajuda={`Enviado por ${s.enviadoPorNome}. Confira os campos com a foto: só entra no Financeiro depois de confirmar.`}
      />
      <FormularioCupom
        cupomId={s.cupomId}
        aviso={s.erroLeitura}
        inicial={{
          data: s.data ?? hoje,
          descricao: s.estabelecimento ?? '',
          caixaId: s.caixaId ?? caixaPj?.id ?? '',
          formaPagamento: s.formaPagamento ?? (s.cartaoId ? 'cartao_credito' : 'pix'),
          contaId: s.contaId ?? '',
          cartaoId: s.cartaoId ?? '',
          destino: s.eventoSugeridoId ? `evento:${s.eventoSugeridoId}` : '',
          grupos,
          totalLidoCentavos: s.valorTotalCentavos,
        }}
        caixas={caixas.map((c) => ({ id: c.id, nome: c.nome, escopo: escopoDoTipoCaixa(c.tipo) }))}
        contas={contas.map((c) => ({ id: c.id, nome: c.apelido, caixaId: c.caixaId }))}
        cartoes={cartoes.map((c) => ({ id: c.id, nome: c.apelido, caixaId: c.caixaId }))}
        categorias={categorias.filter((c) => c.tipo === 'despesa').map((c) => ({ id: c.id, nome: c.nome, escopo: c.escopo }))}
        formas={FORMAS_PAGAMENTO.map((f) => ({ valor: f, texto: NOMES_FORMA[f] }))}
        shows={shows.map((x) => ({ id: x.id, nome: x.rotulo }))}
        centros={centros.map((c) => ({ id: c.id, nome: c.nome }))}
        pessoas={pessoas.map((x) => ({ id: x.id, nome: x.nome }))}
        candidatos={candidatos}
        naoJuntar={s.naoJuntar}
      />
    </>
  );
}
