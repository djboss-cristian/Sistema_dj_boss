import { TRANSPORTES } from '@djboss/simulador';
import { Campo, Escolha } from '@/components/formulario';
import { LINHAS_OUTROS, LINHAS_PEDAGIO } from './linhas';

/** Centavos no formato que a pessoa digita ("1.234,56"). */
export const reaisCampo = (c: number | null | undefined) => (c == null ? '' : `${Math.trunc(c / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${String(c % 100).padStart(2, '0')}`);

export interface ValoresSimulador {
  titulo?: string;
  clienteId?: string | null;
  origem?: string;
  destino?: string;
  segundaCidade?: string | null;
  distanciaKm?: number | null;
  transporte?: string;
  kmPorLitroDecimos?: number | null;
  precoLitroCentavos?: number | null;
  precoLitroData?: string | null;
  pedagios?: { nome: string; valorCentavos: number }[];
  passagemPorPessoaCentavos?: number | null;
  passagemData?: string | null;
  pessoas?: number;
  alimentacaoPorPessoaCentavos?: number;
  alimentacaoCoberta?: boolean;
  outros?: { nome: string; valorCentavos: number; pessoas: number | null; observacao: string | null }[];
  cacheCentavos?: number | null;
  ajudaCustoCentavos?: number | null;
  comissaoBp?: number;
  data?: string;
  incluso?: string;
}

function Secao({ titulo, ajuda, children }: { titulo: string; ajuda?: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-3 rounded-xl border border-borda p-4">
      <legend className="px-1 text-base font-bold">{titulo}</legend>
      {ajuda && <p className="ajuda -mt-1">{ajuda}</p>}
      {children}
    </fieldset>
  );
}

/** Campos do simulador. O mesmo formulário serve para criar e editar. */
export function CamposSimulador({
  v,
  clientes,
  veAnalise,
}: {
  v: ValoresSimulador;
  clientes: { id: string; nome: string; cidade: string | null }[];
  veAnalise: boolean;
}) {
  const pedagios = Array.from({ length: LINHAS_PEDAGIO }, (_, i) => v.pedagios?.[i]);
  const outros = Array.from({ length: LINHAS_OUTROS }, (_, i) => v.outros?.[i]);
  const kmL = v.kmPorLitroDecimos ? String(v.kmPorLitroDecimos / 10).replace('.', ',') : '';
  return (
    <div className="grid gap-5">
      <Secao titulo="Show">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Nome da simulação" nome="titulo" defaultValue={v.titulo ?? ''} required maxLength={150} placeholder="Ex.: Sábado em Ponta Grossa" />
          <Campo rotulo="Data do show" nome="data" type="date" defaultValue={v.data ?? ''} required />
          {clientes.length > 0 && (
            <Escolha
              rotulo="Contratante (opcional)"
              nome="clienteId"
              defaultValue={v.clienteId ?? ''}
              opcoes={[{ valor: '', texto: 'Sem contratante definido' }, ...clientes.map((c) => ({ valor: c.id, texto: c.cidade ? `${c.nome} (${c.cidade})` : c.nome }))]}
              ajuda="Só aparecem os clientes da sua carteira."
            />
          )}
        </div>
      </Secao>

      <Secao titulo="Rota" ajuda="Distância digitada à mão, ida e volta. Em dobra, informe a segunda cidade e some o trecho entre elas.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Origem" nome="origem" defaultValue={v.origem ?? ''} required maxLength={120} placeholder="Ex.: Curitiba/PR" />
          <Campo rotulo="Cidade do show" nome="destino" defaultValue={v.destino ?? ''} required maxLength={120} />
          <Campo rotulo="Segunda cidade, se for dobra (opcional)" nome="segundaCidade" defaultValue={v.segundaCidade ?? ''} maxLength={120} />
          <Campo rotulo="Distância total (km, ida e volta)" nome="distanciaKm" inputMode="numeric" defaultValue={v.distanciaKm ?? ''} required />
        </div>
        <Escolha
          rotulo="Transporte"
          nome="transporte"
          defaultValue={v.transporte ?? 'carro'}
          opcoes={TRANSPORTES.map((t) => ({ valor: t.valor, texto: t.texto }))}
          ajuda="Preencha abaixo só a parte do transporte escolhido; a outra é ignorada."
        />
      </Secao>

      <Secao titulo="Se for de carro">
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo rotulo="Consumo (km por litro)" nome="kmPorLitro" inputMode="decimal" defaultValue={kmL} placeholder="Ex.: 9,5" />
          <Campo rotulo="Preço do litro (R$)" nome="precoLitro" inputMode="decimal" defaultValue={reaisCampo(v.precoLitroCentavos)} placeholder="Ex.: 6,29" />
          <Campo rotulo="Data do preço" nome="precoLitroData" type="date" defaultValue={v.precoLitroData ?? ''} />
        </div>
        <div>
          <p className="rotulo">Pedágios (valor total de ida e volta por praça)</p>
          <div className="grid gap-2">
            {pedagios.map((p, i) => (
              <div key={i} className="grid grid-cols-[1fr_8rem] gap-2">
                <input name={`ped_${i}_nome`} defaultValue={p?.nome ?? ''} className="campo" aria-label={`Praça ${i + 1}`} placeholder={i === 0 ? 'Ex.: Praça São Luiz do Purunã' : ''} maxLength={80} />
                <input name={`ped_${i}_valor`} defaultValue={reaisCampo(p?.valorCentavos)} className="campo" aria-label={`Valor da praça ${i + 1}`} inputMode="decimal" placeholder="R$" />
              </div>
            ))}
          </div>
        </div>
      </Secao>

      <Secao titulo="Se for aéreo ou ônibus">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Passagem por pessoa, ida e volta (R$)" nome="passagem" inputMode="decimal" defaultValue={reaisCampo(v.passagemPorPessoaCentavos)} />
          <Campo rotulo="Data da cotação" nome="passagemData" type="date" defaultValue={v.passagemData ?? ''} />
        </div>
      </Secao>

      <Secao titulo="Equipe e alimentação">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Pessoas que viajam" nome="pessoas" inputMode="numeric" defaultValue={v.pessoas ?? 1} required />
          <Campo rotulo="Alimentação por pessoa (R$)" nome="alimentacao" inputMode="decimal" defaultValue={reaisCampo(v.alimentacaoPorPessoaCentavos || null)} placeholder="0,00" />
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="alimentacaoCoberta" value="1" defaultChecked={v.alimentacaoCoberta ?? false} className="size-5" />
          <span>O contratante cobre a alimentação</span>
        </label>
      </Secao>

      <Secao titulo="Outros" ajuda="Custos avulsos. Com número de pessoas, o valor é por pessoa.">
        <div className="grid gap-2">
          <div className="hidden grid-cols-[1.5fr_7rem_5rem_1.5fr] gap-2 text-sm font-semibold text-texto-suave sm:grid">
            <span>Custo</span>
            <span>Valor (R$)</span>
            <span>Pessoas</span>
            <span>Observação</span>
          </div>
          {outros.map((o, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1.5fr_7rem_5rem_1.5fr]">
              <input name={`out_${i}_nome`} defaultValue={o?.nome ?? ''} className="campo col-span-2 sm:col-span-1" aria-label={`Custo ${i + 1}`} maxLength={80} />
              <input name={`out_${i}_valor`} defaultValue={reaisCampo(o?.valorCentavos)} className="campo" aria-label={`Valor do custo ${i + 1}`} inputMode="decimal" />
              <input name={`out_${i}_pessoas`} defaultValue={o?.pessoas ?? ''} className="campo" aria-label={`Pessoas do custo ${i + 1}`} inputMode="numeric" />
              <input name={`out_${i}_obs`} defaultValue={o?.observacao ?? ''} className="campo col-span-2 sm:col-span-1" aria-label={`Observação do custo ${i + 1}`} maxLength={200} />
            </div>
          ))}
        </div>
      </Secao>

      <Secao titulo="Cachê e proposta">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Cachê (R$)" nome="cache" inputMode="decimal" defaultValue={reaisCampo(v.cacheCentavos)} required ajuda="Valor total da data, com a ajuda de custo." />
          {veAnalise ? (
            <Campo rotulo="Comissão (%)" nome="comissao" inputMode="decimal" defaultValue={String((v.comissaoBp ?? 2000) / 100).replace('.', ',')} />
          ) : (
            <input type="hidden" name="comissao" value={String((v.comissaoBp ?? 2000) / 100)} />
          )}
          {veAnalise ? (
            <Campo
              rotulo="Ajuda de custo (R$)"
              nome="ajuda"
              inputMode="decimal"
              placeholder="0,00"
              defaultValue={reaisCampo(v.ajudaCustoCentavos || undefined)}
              ajuda="Parte do cachê para a viagem. A comissão não incide sobre ela."
            />
          ) : (
            <input type="hidden" name="ajuda" value={reaisCampo(v.ajudaCustoCentavos || undefined)} />
          )}
        </div>
        <label className="block">
          <span className="rotulo">O que está incluído (vai na proposta; uma linha por item)</span>
          <textarea name="incluso" defaultValue={v.incluso ?? ''} rows={4} maxLength={2000} className="campo" placeholder={'Ex.:\nShow de 2 horas\nEquipamento de som do DJ'} />
          <span className="ajuda mt-1 block">A proposta leva só o cachê, a data, a cidade e estes itens. Custos e margem nunca saem.</span>
        </label>
      </Secao>

      <Secao titulo="Guardar para reutilizar (opcional)">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Salvar esta rota com o nome" nome="salvarRotaNome" maxLength={120} ajuda="Guarda origem, destino, distância e pedágios." />
          <Campo rotulo="Salvar os custos de Outros como modelo" nome="salvarModeloNome" maxLength={120} />
        </div>
      </Secao>
    </div>
  );
}
