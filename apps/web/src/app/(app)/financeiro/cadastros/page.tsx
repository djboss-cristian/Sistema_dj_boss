import type { Metadata } from 'next';
import { tem } from '@djboss/core';
import { listarCaixas, listarCartoes, listarContas, tiposDoEscopo } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { escopoAtual } from '@/lib/escopo';
import { exigirModulo } from '@/lib/sessao';
import { adicionarCartao, adicionarConta, removerCartao, removerConta } from '../acoes';

export const metadata: Metadata = { title: 'Contas e cartões' };

export default async function PaginaCadastros() {
  const acesso = await exigirModulo('financeiro');
  const podeEditar = tem(acesso, 'financeiro', 'editar');
  const escopo = await escopoAtual();
  const [todosCaixas, contas, cartoes] = await Promise.all([
    listarCaixas(db(), acesso),
    listarContas(db(), acesso),
    listarCartoes(db(), acesso),
  ]);
  const caixas = todosCaixas.filter((c) => tiposDoEscopo(escopo).includes(c.tipo));
  const opcoesCaixa = caixas.map((c) => ({ valor: c.id, texto: c.nome }));

  return (
    <>
      <CabecalhoPagina
        titulo={`Contas e cartões · ${escopo.toUpperCase()}`}
        ajuda="Cada caixa tem suas contas e seus cartões. Guardamos só os 4 últimos dígitos de cada número."
      />

      <div className="grid gap-4 md:grid-cols-2">
        {caixas.map((c) => {
          const contasDoCaixa = contas.filter((x) => x.caixaId === c.id);
          const cartoesDoCaixa = cartoes.filter((x) => x.caixaId === c.id);
          return (
            <section key={c.id} className="painel" aria-labelledby={`caixa-${c.id}`}>
              <h2 id={`caixa-${c.id}`} className="text-xl font-bold">
                {c.nome}
              </h2>
              <h3 className="mt-4 text-sm font-semibold text-texto-suave">Contas</h3>
              {contasDoCaixa.length ? (
                <ul className="mt-1 divide-y divide-borda">
                  {contasDoCaixa.map((x) => (
                    <Item key={x.id} id={x.id} titulo={x.apelido} detalhe={`${x.banco} · final ${x.ultimosDigitos}`} acao={podeEditar ? removerConta : undefined} />
                  ))}
                </ul>
              ) : (
                <p className="ajuda mt-1">Nenhuma conta neste caixa.</p>
              )}
              <h3 className="mt-4 text-sm font-semibold text-texto-suave">Cartões</h3>
              {cartoesDoCaixa.length ? (
                <ul className="mt-1 divide-y divide-borda">
                  {cartoesDoCaixa.map((x) => (
                    <Item
                      key={x.id}
                      id={x.id}
                      titulo={x.apelido}
                      detalhe={`${x.bandeira} · final ${x.ultimosDigitos} · fecha dia ${x.diaFechamento}, vence dia ${x.diaVencimento}`}
                      acao={podeEditar ? removerCartao : undefined}
                    />
                  ))}
                </ul>
              ) : (
                <p className="ajuda mt-1">Nenhum cartão neste caixa.</p>
              )}
            </section>
          );
        })}
      </div>

      {caixas.length === 0 && (
        <p className="painel">Nenhum caixa cadastrado ainda. Rode o seed ou peça ao administrador para criar os três caixas.</p>
      )}

      {podeEditar && caixas.length > 0 && (
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <section className="painel">
            <h2 className="text-xl font-bold">Adicionar conta</h2>
            <p className="ajuda mb-4 mt-1">A conta fica ligada a um caixa. Os saldos só mudam com lançamentos.</p>
            <Formulario acao={adicionarConta} rotulo="Adicionar conta">
              <Escolha rotulo="Caixa" nome="caixaId" opcoes={opcoesCaixa} />
              <Campo rotulo="Banco" nome="banco" required />
              <Campo rotulo="Nome da conta" nome="apelido" placeholder="Ex.: Conta PJ principal" required />
              <Campo rotulo="4 últimos dígitos" nome="ultimosDigitos" inputMode="numeric" pattern="[0-9]{4}" title="Só os 4 últimos dígitos" required ajuda="Nunca digite o número completo." />
            </Formulario>
          </section>
          <section className="painel">
            <h2 className="text-xl font-bold">Adicionar cartão</h2>
            <p className="ajuda mb-4 mt-1">Cartão PJ fica no caixa PJ; cartão PF, no caixa PF. A fatura nunca é despesa.</p>
            <Formulario acao={adicionarCartao} rotulo="Adicionar cartão">
              <Escolha rotulo="Caixa" nome="caixaId" opcoes={opcoesCaixa} />
              <Campo rotulo="Nome do cartão" nome="apelido" placeholder="Ex.: Cartão PJ" required />
              <Campo rotulo="Bandeira" nome="bandeira" required />
              <Campo rotulo="4 últimos dígitos" nome="ultimosDigitos" inputMode="numeric" pattern="[0-9]{4}" title="Só os 4 últimos dígitos" required ajuda="Nunca digite o número completo." />
              <div className="grid grid-cols-2 gap-3">
                <Campo rotulo="Dia de fechamento" nome="diaFechamento" type="number" min={1} max={31} required />
                <Campo rotulo="Dia de vencimento" nome="diaVencimento" type="number" min={1} max={31} required />
              </div>
            </Formulario>
          </section>
        </div>
      )}
    </>
  );
}

function Item({
  id,
  titulo,
  detalhe,
  acao,
}: {
  id: string;
  titulo: string;
  detalhe: string;
  acao?: Parameters<typeof Formulario>[0]['acao'];
}) {
  return (
    <li className="py-2">
      <p className="font-semibold">{titulo}</p>
      <p className="text-sm text-texto-suave">{detalhe}</p>
      {acao && (
        <details className="mt-1 text-sm">
          <summary className="cursor-pointer text-texto-suave underline-offset-2 hover:underline">Desativar</summary>
          <div className="mt-2">
            <Formulario acao={acao} rotulo="Confirmar desativação" variante="perigo" className="grid gap-2">
              <input type="hidden" name="id" value={id} />
            </Formulario>
          </div>
        </details>
      )}
    </li>
  );
}
