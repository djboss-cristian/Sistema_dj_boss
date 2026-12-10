'use client';
import { formatarReais } from '@djboss/financeiro';
import { Valor } from '../../../componentes';
import type { LinhaLancamento } from '@djboss/financeiro';

interface HistoricoLancamentoProps {
  l: LinhaLancamento;
  onClose?: () => void;
}

function acaoParaTexto(acao: string, antes: Record<string, unknown> | null, depois: Record<string, unknown> | null): string {
  if (acao === 'INSERT') return 'Criado';
  if (acao === 'DELETE') return 'Excluído';
  const antesApagado = antes?.apagado_em ?? null;
  const depoisApagado = depois?.apagado_em ?? null;
  if (antesApagado === null && depoisApagado !== null) return 'Apagado';
  if (antesApagado !== null && depoisApagado === null) return 'Restaurado';
  return 'Editado';
}

function diffValores(antes: Record<string, unknown> | null, depois: Record<string, unknown> | null): React.ReactNode[] {
  if (!antes || !depois) return [];
  const mudancas: React.ReactNode[] = [];
  const chavesInteressantes = [
    'valor_centavos', 'descricao', 'categoria_id', 'subcategoria_id', 'vencimento', 'data_pagamento',
    'status', 'competencia', 'conta_id', 'cartao_id', 'forma_pagamento', 'observacoes',
    'cliente_id', 'evento_id', 'centro_custo_id', 'parcela_numero', 'parcela_total',
    'pago_por_pessoa_id', 'adiantamento_id', 'cupom_id', 'etiquetas'
  ];

  for (const chave of chavesInteressantes) {
    const a = antes[chave];
    const d = depois[chave];
    if (a !== d) {
      let label = chave.replace(/_/g, ' ');
      let va = String(a ?? '');
      let vd = String(d ?? '');

      if (chave === 'valor_centavos') {
        label = 'Valor';
        va = a != null ? formatarReais(Number(a)) : '—';
        vd = d != null ? formatarReais(Number(d)) : '—';
      } else if (chave === 'vencimento' || chave === 'data_pagamento' || chave === 'competencia') {
        if (a) va = new Date(a as string).toLocaleDateString('pt-BR');
        if (d) vd = new Date(d as string).toLocaleDateString('pt-BR');
      } else if (chave === 'status') {
        const nomes: Record<string, string> = {
          previsto: 'Previsto',
          pago: 'Pago',
          cancelado: 'Cancelado',
        };
        va = nomes[va] || va;
        vd = nomes[vd] || vd;
      }

      mudancas.push(
        <div key={chave} className="flex items-baseline justify-between gap-3 py-1.5 border-b border-borda/50 last:border-0">
          <span className="text-sm text-texto-suave capitalize">{label}</span>
          <div className="flex items-baseline gap-2 text-sm font-medium">
            <span className="text-vermelho/70">{va === '—' ? '—' : `${va}`}</span>
            <span className="text-texto-suave">→</span>
            <span className="text-verde/70">{vd === '—' ? '—' : `${vd}`}</span>
          </div>
        </div>
      );
    }
  }
  return mudancas;
}

export function HistoricoLancamento({ l, onClose }: HistoricoLancamentoProps) {
  const temAjustes = l.ajustes && l.ajustes.length > 0;
  const temDivisao = l.divisao && l.divisao.length > 0;

  return (
    <section className="painel" aria-label="Histórico do lançamento">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-bold">Histórico</h2>
        {onClose && (
          <button onClick={onClose} className="text-sm text-texto-suave hover:underline">Fechar</button>
        )}
      </div>
      <p className="ajuda mt-1 mb-3">Toda alteração fica registrada com quem fez, quando e o que mudou.</p>

      {/* Estado atual */}
      <details className="mb-4" open>
        <summary className="cursor-pointer font-semibold flex items-center gap-2">
          <span className="text-texto-suave">Estado atual</span>
          <span className="text-xs font-normal text-texto-suave">(clique para recolher)</span>
        </summary>
        <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
          <div>
            <span className="text-texto-suave text-sm">Status</span>
            <p className="font-medium capitalize">{l.statusExibido}</p>
          </div>
          <div>
            <span className="text-texto-suave text-sm">Valor</span>
            <p className="font-medium"><Valor centavos={l.valorCentavos} /></p>
          </div>
          {l.dataPagamento && (
            <div>
              <span className="text-texto-suave text-sm">Pago em</span>
              <p className="font-medium">{new Date(l.dataPagamento).toLocaleDateString('pt-BR')}</p>
            </div>
          )}
          {l.vencimento && (
            <div>
              <span className="text-texto-suave text-sm">Vencimento</span>
              <p className="font-medium">{new Date(l.vencimento).toLocaleDateString('pt-BR')}</p>
            </div>
          )}
          {l.categoriaNome && (
            <div>
              <span className="text-texto-suave text-sm">Categoria</span>
              <p className="font-medium">{[l.categoriaNome, l.subcategoriaNome].filter(Boolean).join(' › ')}</p>
            </div>
          )}
          {l.formaPagamento && (
            <div>
              <span className="text-texto-suave text-sm">Forma</span>
              <p className="font-medium capitalize">{l.formaPagamento.replace(/_/g, ' ')}</p>
            </div>
          )}
          {l.contaApelido && (
            <div>
              <span className="text-texto-suave text-sm">Conta</span>
              <p className="font-medium">{l.contaApelido}{l.ultimosDigitos ? ` •••• ${l.ultimosDigitos}` : ''}</p>
            </div>
          )}
          {l.cartaoApelido && (
            <div>
              <span className="text-texto-suave text-sm">Cartão</span>
              <p className="font-medium">{l.cartaoApelido}{l.ultimosDigitos ? ` •••• ${l.ultimosDigitos}` : ''}</p>
            </div>
          )}
        </div>
      </details>

      {/* Ajustes (juros/multa/desconto/correção) */}
      {temAjustes && (
        <details className="mb-4" open>
          <summary className="cursor-pointer font-semibold">
            Ajustes e juros ({l.ajustes!.length})
          </summary>
          <ul className="mt-2 divide-y divide-borda">
            {l.ajustes!.map((a) => (
              <li key={a.id} className="flex justify-between gap-3 py-2">
                <div className="flex flex-col gap-1">
                  <span className="text-sm font-medium capitalize">{a.tipoAjuste}</span>
                  {a.dataPagamento && <span className="text-xs text-texto-suave">Pago em {new Date(a.dataPagamento).toLocaleDateString('pt-BR')}</span>}
                </div>
                <Valor centavos={a.valorCentavos} className="font-semibold shrink-0" />
              </li>
            ))}
            <li className="flex justify-between gap-3 py-2 font-bold">
              <span>Total pago</span>
              <Valor centavos={l.totalPagoCentavos ?? 0} />
            </li>
          </ul>
        </details>
      )}

      {/* Divisões/rateio */}
      {temDivisao && (
        <details className="mb-4" open>
          <summary className="cursor-pointer font-semibold">
            Rateio / Divisão ({l.divisao!.length})
          </summary>
          <ul className="mt-2 divide-y divide-borda">
            {l.divisao!.map((d) => (
              <li key={d.id} className="flex justify-between gap-3 py-2">
                <span>{d.integrante}</span>
                <span className="font-semibold shrink-0">
                  {d.percentualBp != null ? `${(d.percentualBp / 100).toLocaleString('pt-BR')}%` : formatarReais(d.valorCentavos!)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* Auditoria (placeholder - precisa de API server-side) */}
      <details className="mb-4">
        <summary className="cursor-pointer font-semibold">
          Auditoria completa (somente administrador)
        </summary>
        <p className="ajuda mt-2">
          O histórico detalhado de cada alteração (quem, quando, antes/depois) está disponível na tela
          <strong>Atividade</strong> do administrador, filtrando por <strong>Financeiro › Lançamento</strong>.
        </p>
        <p className="ajuda mt-2 text-amarelo">
          Esta versão mostra um resumo. Para ver o diff campo a campo, acesse Atividade › Financeiro.
        </p>
      </details>

      {/* Origem (resumo) */}
      <details className="mb-4">
        <summary className="cursor-pointer font-semibold">
          Como foi criado
        </summary>
        <p className="ajuda mt-2">
          {l.origem === 'manual' && 'Lançado manualmente pelo usuário.'}
          {l.origem === 'cupom' && 'Criado a partir da foto de um cupom fiscal (leitura por IA).'}
          {l.origem === 'extrato' && 'Importado de arquivo OFX/CSV do banco.'}
          {l.origem === 'open_finance' && 'Veio da sincronização via Open Finance (banco conectado).'}
          {l.origem === 'system_one' && 'Importado da exportação do System One.'}
          {l.origem === 'crm' && 'Gerado automaticamente ao fechar uma venda no CRM.'}
          {l.origem === 'recorrencia' && 'Gerado por uma despesa recorrente (fixa/parcelada/balão).'}
          {l.origem === 'ajuste' && 'Ajuste de juros, multa, desconto ou correção sobre outra parcela.'}
          {l.origem === 'adiantamento' && 'Gasto feito com dinheiro de um adiantamento de viagem.'}
          {!['manual','cupom','extrato','open_finance','system_one','crm','recorrencia','ajuste','adiantamento'].includes(l.origem ?? '') && 'Origem não identificada.'}
        </p>
        {l.chaveOffline && (
          <p className="ajuda mt-1 text-xs text-texto-suave">
            Chave offline: {l.chaveOffline} (evita duplicidade no reenvio sem internet)
          </p>
        )}
        {l.cupomId && (
          <p className="ajuda mt-1 text-xs text-texto-suave">
            Cupom: {l.cupomId}{l.modelo && ` · modelo ${l.modelo}`}{l.tokensUsados && ` · ${l.tokensUsados} tokens`}
          </p>
        )}
        {l.transacaoId && (
          <p className="ajuda mt-1 text-xs text-texto-suave">
            Transação bancária: {l.transacaoId}
          </p>
        )}
      </details>
    </section>
  );
}