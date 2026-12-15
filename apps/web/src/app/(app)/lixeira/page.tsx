import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { diasRestantesNaLixeira, ehAdministrador, listarLixeira, NOMES_TIPO_LIXEIRA, podeVerLixeira } from '@djboss/core';
import { hojeEmSaoPaulo, lerConfiguracao } from '@djboss/financeiro';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { obterAcesso } from '@/lib/sessao';
import { restaurarFormAcao } from './acoes';
import { ApagarDeVez } from './apagar-de-vez';

export const metadata: Metadata = { title: 'Lixeira' };

const quando = (d: Date) =>
  d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(', ', ' às ');

const textoPrazo = (dias: number) => (dias === 0 ? 'Some hoje' : dias === 1 ? 'Some amanhã' : `Some em ${dias} dias`);

export default async function PaginaLixeira() {
  const acesso = await obterAcesso();
  if (!podeVerLixeira(acesso)) notFound();
  const admin = ehAdministrador(acesso);
  const hoje = hojeEmSaoPaulo();
  const [itens, prazo] = await Promise.all([listarLixeira(db(), acesso), lerConfiguracao(db(), 'lixeira_dias')]);
  const dias = Number(prazo) || 30;

  return (
    <>
      <CabecalhoPagina
        titulo="Lixeira"
        ajuda={`O que você apagou fica aqui por ${dias} dias. Restaurar traz de volta junto com o que estava ligado.`}
      />

      {itens.length === 0 && (
        <div className="estado-vazio">
          <p className="text-lg font-semibold">A lixeira está vazia</p>
          <p className="mt-1 text-texto-suave">Itens apagados aparecem aqui por alguns dias antes de sumirem de vez.</p>
        </div>
      )}

      <ul className="grid gap-3">
        {itens.map((i) => {
          const restantes = diasRestantesNaLixeira(i.apagadoEm, hoje, dias);
          return (
            <li key={i.lote} className="painel">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-texto-suave">{NOMES_TIPO_LIXEIRA[i.tipo]}</p>
                  <p className="break-words text-lg font-semibold">{i.rotulo}</p>
                  <p className="text-sm text-texto-suave">
                    Apagado por {i.apagadoPorNome ?? 'alguém'} em {quando(i.apagadoEm)}
                  </p>
                  {i.itensLigados > 0 && (
                    <p className="text-sm text-texto-suave">
                      Com mais {i.itensLigados} {i.itensLigados === 1 ? 'item ligado' : 'itens ligados'}
                    </p>
                  )}
                </div>
                <p className={`text-sm font-semibold ${restantes <= 3 ? 'text-vermelho' : 'text-texto-suave'}`}>{textoPrazo(restantes)}</p>
              </div>
              <div className="mt-3 flex flex-wrap items-start gap-3">
                <Formulario acao={restaurarFormAcao} rotulo="Restaurar" rotuloEnviando="Restaurando…" variante="secundario" limparAoSalvar={false} className="grid gap-1">
                  <input type="hidden" name="lote" value={i.lote} />
                </Formulario>
                {admin && <ApagarDeVez lote={i.lote} nome={i.rotulo} ligados={i.itensLigados} />}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
