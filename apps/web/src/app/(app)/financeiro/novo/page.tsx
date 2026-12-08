import type { Metadata } from 'next';
import {
  FORMAS_PAGAMENTO,
  hojeEmSaoPaulo,
  listarCaixas,
  listarCartoes,
  listarCategorias,
  listarCentrosCusto,
  listarContas,
  NOMES_FORMA,
  pessoasParaPagoPor,
  nomeDoEscopo,
  tiposDoEscopo,
} from '@djboss/financeiro';
import { showsParaLancamento, sugerirCentroCusto } from '@djboss/eventos';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { exigirModulo } from '@/lib/sessao';
import { FormularioLancamento } from './formulario-lancamento';
import { FilaPendente } from './sincronizar-fila';
import type { Modo, Repeticao } from './tipos';

export const metadata: Metadata = { title: 'Novo lançamento' };

const REPETICOES: Repeticao[] = ['unica', 'por_evento', 'fixa_mensal', 'fixa_prazo', 'parcelada', 'balao_anual'];

export default async function PaginaNovo({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const acesso = await exigirModulo('financeiro', 'editar');
  const sp = await searchParams;
  const pedida = String(sp.repeticao ?? '') as Repeticao;
  // ?tipo=cartao abre a despesa já como compra no cartão.
  const cartaoInicial = sp.tipo === 'cartao';
  const modo = (['despesa', 'receita', 'transferencia'] as Modo[]).includes(sp.tipo as Modo) ? (sp.tipo as Modo) : 'despesa';
  const hoje = hojeEmSaoPaulo();
  const escopo = await escopoAtual();
  const [todosCaixas, contas, cartoes, categorias, shows, centros, sugestao, pessoas] = await Promise.all([
    listarCaixas(db(), acesso),
    listarContas(db(), acesso),
    listarCartoes(db(), acesso),
    listarCategorias(db(), acesso, escopo),
    escopo === 'pj' ? showsParaLancamento(db(), acesso, hoje) : Promise.resolve([]),
    listarCentrosCusto(db(), acesso),
    escopo === 'pj' ? sugerirCentroCusto(db(), acesso, hoje) : Promise.resolve(null),
    pessoasParaPagoPor(db(), acesso),
  ]);
  // Só o caixa escolhido (PJ ou PF): as categorias e os cartões dele.
  const caixas = todosCaixas.filter((c) => tiposDoEscopo(escopo).includes(c.tipo));
  const evento = typeof sp.evento === 'string' && shows.some((s) => s.id === sp.evento) ? sp.evento : undefined;
  // Show do dia (ou da véspera) já vem sugerido; o pedido pela URL (?evento=) vale mais.
  const sugerido = sugestao?.eventoId && shows.some((s) => s.id === sugestao.eventoId) ? `evento:${sugestao.eventoId}` : '';

  return (
    <>
      <CabecalhoPagina
        titulo={`Novo lançamento · ${escopo.toUpperCase()}`}
        ajuda={`Despesa ou receita do caixa ${nomeDoEscopo(escopo).toLowerCase()} (troque PJ/PF no topo), ou transferência entre caixas. Sem internet, o lançamento fica guardado no aparelho e é enviado depois.`}
      />
      <FilaPendente usuarioId={acesso.usuarioId} />
      <div className="painel max-w-2xl">
        {caixas.length === 0 ? (
          <p>Nenhum caixa cadastrado ainda.</p>
        ) : (
          <FormularioLancamento
            usuarioId={acesso.usuarioId}
            hoje={hoje}
            modoInicial={modo}
            cartaoInicial={cartaoInicial}
            repeticaoInicial={REPETICOES.includes(pedida) ? pedida : 'unica'}
            caixas={caixas.map((c) => ({ id: c.id, nome: c.nome }))}
            caixasDestino={todosCaixas.map((c) => ({ id: c.id, nome: c.nome }))}
            contas={contas.map((c) => ({ id: c.id, apelido: c.apelido, caixaId: c.caixaId }))}
            cartoes={cartoes.map((c) => ({ id: c.id, apelido: c.apelido, caixaId: c.caixaId, diaFechamento: c.diaFechamento }))}
            categorias={categorias}
            formas={FORMAS_PAGAMENTO.map((f) => ({ valor: f, texto: NOMES_FORMA[f] }))}
            shows={shows}
            centros={centros.map((c) => ({ id: c.id, nome: c.nome }))}
            pessoas={pessoas}
            eventoInicial={evento}
            destinoSugerido={evento ? undefined : sugerido || undefined}
          />
        )}
      </div>
    </>
  );
}
