import type { Metadata } from 'next';
import Link from 'next/link';
import { ESCOPOS, faturasAnteriores, formatarReais, lerInicio, listarCartoes, saldosDeAbertura } from '@djboss/financeiro';
import { parcelasParaMarcar, showsAntesDoInicio } from '@djboss/eventos';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR, diaMes, valorParaCampo } from '@/lib/formatar';
import { exigirAdministradorOu404 } from '@/lib/sessao';
import { definirInicioAcao, definirSaldoAcao, faturaAnteriorAcao, historicoAcao, marcarParcelaAcao } from './acoes';

export const metadata: Metadata = { title: 'Início do controle' };

const PASSOS = [
  { n: 1, titulo: 'Data de início' },
  { n: 2, titulo: 'Saldos de abertura' },
  { n: 3, titulo: 'Parcelas já recebidas' },
  { n: 4, titulo: 'Fatura anterior' },
] as const;

export default async function PaginaInicioDoControle({ searchParams }: { searchParams: Promise<{ passo?: string }> }) {
  const acesso = await exigirAdministradorOu404();
  const { passo: pedido } = await searchParams;
  const passo = PASSOS.find((p) => String(p.n) === pedido)?.n ?? 1;
  const inicios = { pj: await lerInicio(db(), 'pj'), pf: await lerInicio(db(), 'pf') };

  return (
    <>
      <CabecalhoPagina
        titulo="Início do controle"
        ajuda="Comece a usar o sistema no meio do ano com os saldos certos: data de início, saldo de cada conta, parcelas já recebidas e a fatura do cartão que já estava aberta."
      />
      <nav aria-label="Passos" className="mb-4">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PASSOS.map((p) => (
            <li key={p.n}>
              <Link
                href={`/configuracao/inicio?passo=${p.n}`}
                aria-current={p.n === passo ? 'step' : undefined}
                className={`block rounded-lg px-3 py-2 text-sm font-semibold hover:bg-superficie-2 ${p.n === passo ? 'bg-superficie-2 text-texto' : 'text-texto-suave'}`}
              >
                {p.n}. {p.titulo}
              </Link>
            </li>
          ))}
        </ol>
      </nav>

      {passo === 1 && <PassoData inicios={inicios} />}
      {passo === 2 && <PassoSaldos inicios={inicios} saldos={await saldosDeAbertura(db(), acesso)} />}
      {passo === 3 && (
        <PassoParcelas
          inicio={inicios.pj}
          shows={await parcelasParaMarcar(db(), acesso)}
          historico={await showsAntesDoInicio(db(), acesso)}
        />
      )}
      {passo === 4 && (
        <PassoFatura cartoes={await listarCartoes(db(), acesso)} faturas={await faturasAnteriores(db(), acesso)} />
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        {passo > 1 && (
          <Link href={`/configuracao/inicio?passo=${passo - 1}`} className="botao-secundario">
            Voltar
          </Link>
        )}
        {passo < PASSOS.length ? (
          <Link href={`/configuracao/inicio?passo=${passo + 1}`} className="botao-principal">
            Próximo passo
          </Link>
        ) : (
          <Link href="/financeiro" className="botao-principal">
            Ir para o Financeiro
          </Link>
        )}
      </div>
    </>
  );
}

type Inicios = { pj: string | null; pf: string | null };

function PassoData({ inicios }: { inicios: Inicios }) {
  return (
    <section className="grid gap-4 sm:grid-cols-2" aria-label="Data de início">
      {ESCOPOS.map((e) => (
        <div key={e.valor} className="painel">
          <h2 className="mb-1 text-lg font-bold">{e.longo}</h2>
          <p className="ajuda mb-3">
            {inicios[e.valor] ? `O controle começa em ${dataBR(inicios[e.valor])}.` : 'Sem data: o controle vale desde sempre.'}
          </p>
          <Formulario acao={definirInicioAcao} rotulo="Salvar data" limparAoSalvar={false}>
            <input type="hidden" name="escopo" value={e.valor} />
            <Campo
              rotulo="O controle financeiro começa em"
              nome="data"
              type="date"
              defaultValue={inicios[e.valor] ?? ''}
              ajuda="Deixe em branco para lançar o passado (desde sempre)."
            />
          </Formulario>
        </div>
      ))}
    </section>
  );
}

function PassoSaldos({ inicios, saldos }: { inicios: Inicios; saldos: Awaited<ReturnType<typeof saldosDeAbertura>> }) {
  if (!saldos.length) {
    return <p className="painel">Nenhuma conta cadastrada. Cadastre as contas no Financeiro e volte aqui.</p>;
  }
  return (
    <section className="grid gap-4 sm:grid-cols-2" aria-label="Saldos de abertura">
      {saldos.map((s) => {
        const inicio = inicios[s.escopo];
        return (
          <div key={s.contaId} className="painel">
            <h2 className="text-lg font-bold">{s.apelido}</h2>
            <p className="ajuda mb-3">
              {s.banco} · {s.escopo.toUpperCase()}
              {s.valorCentavos != null && ` · hoje: ${formatarReais(s.valorCentavos)} em ${dataBR(s.data)}`}
            </p>
            {inicio ? (
              <Formulario acao={definirSaldoAcao} rotulo="Salvar saldo" limparAoSalvar={false}>
                <input type="hidden" name="contaId" value={s.contaId} />
                <Campo
                  rotulo={`Saldo em ${dataBR(inicio)}`}
                  nome="valor"
                  inputMode="decimal"
                  placeholder="0,00"
                  defaultValue={s.valorCentavos == null ? '' : s.valorCentavos < 0 ? `-${valorParaCampo(-s.valorCentavos)}` : valorParaCampo(s.valorCentavos)}
                  ajuda="Pode ser negativo (ex.: -150,00)."
                  required
                />
              </Formulario>
            ) : (
              <p className="text-sm text-amarelo">Defina a data de início do {s.escopo.toUpperCase()} no passo 1.</p>
            )}
          </div>
        );
      })}
    </section>
  );
}

function PassoParcelas({
  inicio,
  shows,
  historico,
}: {
  inicio: string | null;
  shows: Awaited<ReturnType<typeof parcelasParaMarcar>>;
  historico: Awaited<ReturnType<typeof showsAntesDoInicio>>;
}) {
  if (!inicio) return <p className="painel">Defina a data de início do PJ no passo 1.</p>;
  return (
    <div className="grid gap-6">
      <section aria-labelledby="t-parcelas">
        <h2 id="t-parcelas" className="mb-1 text-lg font-bold">Parcelas de shows já vendidos</h2>
        <p className="ajuda mb-3">
          Marque o que você já recebeu antes de {dataBR(inicio)}. Marcada: fica no histórico do show, fora do caixa. Desmarcada: vira
          &quot;a receber&quot;. A comissão acompanha a parcela.
        </p>
        {shows.length === 0 ? (
          <p className="painel">Nenhum show com parcela vencendo antes da data de início.</p>
        ) : (
          <ul className="grid gap-3">
            {shows.map((s) => (
              <li key={s.eventoId} className="painel">
                <h3 className="mb-2 font-semibold">{s.rotulo}</h3>
                <ul className="grid gap-2">
                  {s.parcelas.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-borda pt-2">
                      <span>
                        {p.recebida ? '☑' : '☐'} Parcela {p.numero}/{p.total} · {diaMes(p.vencimento)} · {formatarReais(p.valorCentavos)}
                      </span>
                      <Formulario
                        acao={marcarParcelaAcao}
                        rotulo={p.recebida ? 'Desmarcar' : 'Recebi'}
                        rotuloEnviando="Salvando…"
                        variante="secundario"
                        limparAoSalvar={false}
                        className="flex items-start"
                      >
                        <input type="hidden" name="parcelaId" value={p.id} />
                        <input type="hidden" name="recebida" value={p.recebida ? 'nao' : 'sim'} />
                      </Formulario>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="t-historico">
        <h2 id="t-historico" className="mb-1 text-lg font-bold">Shows inteiros antes da data</h2>
        <p className="ajuda mb-3">Viram histórico: ficam na agenda e no CRM, sem financeiro. O que ainda estava a receber deles é cancelado. Nada vem marcado: escolha só os que já foram acertados.</p>
        {historico.length === 0 ? (
          <p className="painel">Nenhum show inteiro antes da data de início.</p>
        ) : (
          <Formulario acao={historicoAcao} rotulo="Virar histórico" variante="secundario" className="painel grid gap-3">
            <ul className="grid gap-2">
              {historico.map((s) => (
                <li key={s.eventoId}>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="evento" value={s.eventoId} />
                    <span>
                      {s.rotulo}
                      {s.cacheCentavos != null && ` · ${formatarReais(s.cacheCentavos)}`}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <label className="flex items-center gap-2 font-semibold">
              <input type="checkbox" name="confirmo" value="sim" required />
              <span>Confirmo: esses shows ficam sem financeiro.</span>
            </label>
          </Formulario>
        )}
      </section>
    </div>
  );
}

function PassoFatura({
  cartoes,
  faturas,
}: {
  cartoes: Awaited<ReturnType<typeof listarCartoes>>;
  faturas: Awaited<ReturnType<typeof faturasAnteriores>>;
}) {
  if (!cartoes.length) return <p className="painel">Nenhum cartão cadastrado.</p>;
  return (
    <section className="grid gap-4 sm:grid-cols-2" aria-label="Fatura anterior ao controle">
      {cartoes.map((k) => {
        const f = faturas.find((x) => x.cartaoId === k.id);
        return (
          <div key={k.id} className="painel">
            <h2 className="text-lg font-bold">{k.apelido}</h2>
            <p className="ajuda mb-3">
              {f
                ? `Fatura anterior: ${formatarReais(f.valorCentavos)}, vence ${dataBR(f.vencimento)}.`
                : 'A fatura já aberta entra como um lançamento único, "Fatura anterior ao controle".'}
            </p>
            <Formulario acao={faturaAnteriorAcao} rotulo="Salvar fatura" limparAoSalvar={false}>
              <input type="hidden" name="cartaoId" value={k.id} />
              <Campo rotulo="Valor da fatura" nome="valor" inputMode="decimal" placeholder="0,00" defaultValue={f ? valorParaCampo(f.valorCentavos) : ''} required />
              <Campo rotulo="Vencimento" nome="vencimento" type="date" defaultValue={f?.vencimento ?? ''} required />
            </Formulario>
          </div>
        );
      })}
    </section>
  );
}
