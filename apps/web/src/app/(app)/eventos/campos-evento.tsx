import { COMISSAO_PADRAO_BP, percentualDeBp, type EventoDetalhado } from '@djboss/eventos';
import { Campo, Escolha } from '@/components/formulario';
import { valorParaCampo } from '@/lib/formatar';

/** Campos do show, usados em "Novo show" e em "Corrigir dados". */
export function CamposEvento({
  e,
  mostrarCache,
  mostrarComissao = false,
  comissaoPadraoBp = COMISSAO_PADRAO_BP,
  vendedores,
  artistas,
  clientes,
  hoje,
}: {
  e?: EventoDetalhado;
  mostrarCache: boolean;
  /** Só para quem tem Financeiro (ver). */
  mostrarComissao?: boolean;
  /** Comissão padrão da Configuração, para o show novo. */
  comissaoPadraoBp?: number;
  /** Só para quem vê todos os shows (escolhe quem fechou). */
  vendedores?: { id: string; nome: string }[];
  /** Artistas cadastrados (para vincular o show). */
  artistas?: { id: string; nome: string }[];
  /** Clientes da carteira (só para quem tem CRM). Sem a lista, o contratante fica só como texto. */
  clientes?: { id: string; nome: string; cidade: string | null }[];
  hoje: string;
}) {
  return (
    <>
      <Campo rotulo="Nome do show" nome="nome" defaultValue={e?.nome} required placeholder="Ex.: Rodeio de Exemplo" />
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo rotulo="Data" nome="data" type="date" defaultValue={e?.data ?? hoje} required />
        <Campo rotulo="Início" nome="inicio" type="time" defaultValue={e?.inicio ?? ''} ajuda="Antes das 06:00 conta como madrugada da noite do show." />
        <Campo rotulo="Fim" nome="fim" type="time" defaultValue={e?.fim ?? ''} ajuda="Sem fim, contamos 2 horas." />
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_6rem]">
        <Campo rotulo="Cidade" nome="cidade" defaultValue={e?.cidade} required />
        <Campo rotulo="UF" nome="uf" defaultValue={e?.uf ?? ''} maxLength={2} className="campo uppercase" />
      </div>
      <Campo rotulo="Casa / local" nome="local" defaultValue={e?.local ?? ''} />
      {clientes ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Escolha
            rotulo="Contratante (cliente do CRM)"
            nome="clienteId"
            defaultValue={e?.clienteId ?? ''}
            opcoes={[
              { valor: '', texto: 'Nenhum / não cadastrado' },
              ...clientes.map((c) => ({ valor: c.id, texto: c.cidade ? `${c.nome} (${c.cidade})` : c.nome })),
            ]}
            ajuda="A receita do cachê fica ligada a este cliente."
          />
          <Campo rotulo="Contratante (texto)" nome="contratante" defaultValue={e?.contratante ?? ''} ajuda="Só se não estiver no CRM." />
        </div>
      ) : (
        <Campo rotulo="Contratante" nome="contratante" defaultValue={e?.contratante ?? ''} />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Escolha
          rotulo="Status"
          nome="status"
          defaultValue={e && e.status !== 'cinza' ? e.status : 'verde'}
          opcoes={[
            { valor: 'verde', texto: 'Confirmado (verde)' },
            { valor: 'amarelo', texto: 'Reserva (amarelo)' },
          ]}
          ajuda="Só o confirmado gera o cachê previsto no financeiro."
        />
        <Campo rotulo="Prazo da reserva" nome="prazoReserva" type="date" defaultValue={e?.prazoReserva ?? ''} ajuda="Obrigatório para reserva." />
      </div>
      {mostrarCache && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo
            rotulo="Valor total (R$)"
            nome="cache"
            inputMode="decimal"
            placeholder="0,00"
            defaultValue={valorParaCampo(e?.cacheCentavos)}
            ajuda="Cachê artístico mais a ajuda de custo. Obrigatório para show confirmado."
          />
          <Campo
            rotulo="Ajuda de custo (R$)"
            nome="ajuda"
            inputMode="decimal"
            placeholder="0,00"
            defaultValue={e?.ajudaCustoCentavos ? valorParaCampo(e.ajudaCustoCentavos) : ''}
            ajuda="Parte do valor para a viagem. Entra na última parcela, sem comissão."
          />
          {mostrarComissao && (
            <Campo
              rotulo="Comissão da agência (%)"
              nome="comissao"
              inputMode="decimal"
              defaultValue={percentualDeBp(e?.comissaoBp ?? comissaoPadraoBp)}
              required
              ajuda={`Vale só sobre o cachê artístico. Padrão: ${percentualDeBp(comissaoPadraoBp)}%.`}
            />
          )}
        </div>
      )}
      {artistas && artistas.length > 0 && (
        <Escolha
          rotulo="Artista"
          nome="artistaId"
          defaultValue={(e as any)?.artistaId ?? ''}
          opcoes={[{ valor: '', texto: 'Nenhum / agência' }, ...artistas.map((a) => ({ valor: a.id, texto: a.nome }))]}
          ajuda="Vincule o show a um artista cadastrado."
        />
      )}
      {vendedores && (
        <Escolha
          rotulo="Quem fechou (vendedor)"
          nome="vendedorId"
          defaultValue={e?.vendedorId ?? ''}
          opcoes={[{ valor: '', texto: 'Ninguém / direto' }, ...vendedores.map((v) => ({ valor: v.id, texto: v.nome }))]}
        />
      )}
      <label className="block">
        <span className="rotulo">Observações</span>
        <textarea name="observacoes" defaultValue={e?.observacoes ?? ''} rows={3} className="campo py-2" />
      </label>
    </>
  );
}
