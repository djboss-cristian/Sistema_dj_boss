import type { Metadata } from 'next';
import { tem } from '@djboss/core';
import { aReembolsar, FORMAS_PAGAMENTO, hojeEmSaoPaulo, listarCaixas, listarContas, NOMES_FORMA, tiposDoEscopo } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { exigirModulo } from '@/lib/sessao';
import { CartaoReembolso } from './cartao-reembolso';

export const metadata: Metadata = { title: 'A reembolsar' };

export default async function PaginaAReembolsar() {
  const acesso = await exigirModulo('financeiro');
  const escopo = await escopoAtual();
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const [pessoas, caixas, contas] = await Promise.all([aReembolsar(db(), acesso, escopo), listarCaixas(db(), acesso), listarContas(db(), acesso)]);
  const caixasDoEscopo = new Set(caixas.filter((c) => tiposDoEscopo(escopo).includes(c.tipo)).map((c) => c.id));
  const contasDoEscopo = contas.filter((c) => caixasDoEscopo.has(c.caixaId));
  const total = pessoas.reduce((t, p) => t + p.totalCentavos, 0);

  return (
    <>
      <CabecalhoPagina
        titulo={`A reembolsar · ${escopo.toUpperCase()}`}
        ajuda="Despesas que alguém pagou do próprio bolso (campo “Pago por” no lançamento). Elas já contam como custo do mês, mas o dinheiro só sai do caixa quando você reembolsa."
      />
      {pessoas.length === 0 ? (
        <div className="painel max-w-prose">
          <p className="font-semibold">Nada a reembolsar.</p>
          <p className="mt-1 text-texto-suave">Quando uma despesa for lançada como paga por uma pessoa, ela aparece aqui.</p>
        </div>
      ) : (
        <>
          <p className="mb-3 text-texto-suave">
            {pessoas.length} {pessoas.length === 1 ? 'pessoa' : 'pessoas'} a reembolsar ·{' '}
            <strong className="tabular-nums text-texto">R$ {(total / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</strong>
          </p>
          <div className="grid max-w-3xl gap-4">
            {pessoas.map((p) => (
              <CartaoReembolso
                key={p.pessoaId}
                nome={p.nome}
                totalCentavos={p.totalCentavos}
                itens={p.lancamentos}
                hoje={hojeEmSaoPaulo()}
                contas={contasDoEscopo.map((c) => ({ id: c.id, apelido: c.apelido }))}
                formas={FORMAS_PAGAMENTO.filter((f) => f !== 'cartao_credito').map((f) => ({ valor: f, texto: NOMES_FORMA[f] }))}
                podeEditar={podeEditar}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}
