import Link from 'next/link';
import { tem, type Acesso } from '@djboss/core';
import { modeloDeContratoAtivo, vendaDoShow } from '@djboss/crm';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { dataBR } from '@/lib/formatar';
import { gerarContratoAcao, registrarPosVendaAcao } from './acoes-venda';

const quando = (d: Date) =>
  d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * Contratos e pós-venda de um show, para quem tem CRM e o cliente na carteira.
 * Sem CRM (ou fora da carteira) não mostra nada: o resto da página segue igual.
 */
export async function VendaDoShow({ acesso, eventoId }: { acesso: Acesso; eventoId: string }) {
  if (!tem(acesso, 'crm', 'ver')) return null;
  const dados = await Promise.all([vendaDoShow(db(), acesso, eventoId), modeloDeContratoAtivo(db())]).catch(() => null);
  if (!dados) return null;
  const [{ data, status, contratos, posVenda }, modelo] = dados;
  if (status === 'cinza' && !contratos.length && !posVenda) return null;
  const evento = { id: eventoId, data };
  const editar = tem(acesso, 'crm', 'editar');
  const passou = evento.data < hojeEmSaoPaulo();

  return (
    <>
      <section className="painel" aria-labelledby="t-contrato">
        <h2 id="t-contrato" className="text-lg font-bold">
          Contrato
        </h2>
        {contratos.length === 0 ? (
          <p className="mt-1 text-sm text-texto-suave">Nenhum contrato gerado.</p>
        ) : (
          <ul className="mt-2 grid gap-2">
            {contratos.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-borda pt-2">
                <span>
                  <span className="font-semibold">Versão {k.versao}</span>
                  <span className="block text-sm text-texto-suave">
                    {quando(k.geradoEm)} · {k.geradoPor}
                  </span>
                </span>
                <a href={`/crm/contrato/${k.id}`} className="botao-secundario min-h-11">
                  Baixar .docx
                </a>
              </li>
            ))}
          </ul>
        )}
        {editar &&
          (modelo ? (
            <div className="mt-3">
              <Formulario acao={gerarContratoAcao} rotulo={contratos.length ? 'Gerar nova versão' : 'Gerar contrato'} rotuloEnviando="Gerando…" variante="secundario">
                <input type="hidden" name="eventoId" value={evento.id} />
              </Formulario>
            </div>
          ) : (
            <p className="mt-3 rounded-xl border border-amarelo bg-amarelo/10 p-3 text-sm">
              Sem modelo de contrato, nenhum contrato é gerado. O dono envia o modelo (.docx) em{' '}
              <Link href="/configuracao?secao=documentos#modelo-contrato" className="font-semibold underline">
                Configuração
              </Link>
              .
            </p>
          ))}
      </section>

      <section className="painel" aria-labelledby="t-posvenda">
        <h2 id="t-posvenda" className="text-lg font-bold">
          Pós-venda
        </h2>
        {posVenda ? (
          <div className="mt-2 grid gap-1">
            {posVenda.nota != null && <p className="font-semibold">Nota {posVenda.nota} de 5</p>}
            <p className="whitespace-pre-line">{posVenda.feedback}</p>
            {posVenda.proximaDataSugerida && (
              <p className="text-sm">
                Próxima data sugerida: <span className="font-semibold">{dataBR(posVenda.proximaDataSugerida)}</span>
              </p>
            )}
            <p className="text-sm text-texto-suave">
              {quando(posVenda.registradoEm)} · {posVenda.registradoPorNome}
            </p>
          </div>
        ) : !passou ? (
          <p className="mt-1 text-sm text-texto-suave">Depois do show, registre aqui o retorno do contratante.</p>
        ) : editar ? (
          <div className="mt-2">
            <Formulario acao={registrarPosVendaAcao} rotulo="Registrar pós-venda" rotuloEnviando="Salvando…">
              <input type="hidden" name="eventoId" value={evento.id} />
              <label className="block">
                <span className="rotulo">Nota do contratante (opcional)</span>
                <select name="nota" className="campo" defaultValue="">
                  <option value="">Sem nota</option>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="rotulo">Como foi, segundo o contratante</span>
                <textarea name="feedback" required rows={3} maxLength={2000} className="campo py-2" placeholder="Ex.: casa cheia, querem repetir no inverno" />
              </label>
            </Formulario>
          </div>
        ) : (
          <p className="mt-1 text-sm text-texto-suave">Sem pós-venda registrado.</p>
        )}
      </section>
    </>
  );
}
