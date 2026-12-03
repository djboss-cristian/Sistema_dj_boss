import { Campo, Escolha } from '@/components/formulario';
import { valorParaCampo } from '@/lib/formatar';

/** Campos comuns de "Nova negociação" e da edição. */
export function FormNegociacao({
  origens,
  valores,
}: {
  origens: { valor: string; texto: string }[];
  valores?: {
    titulo: string;
    origem: string;
    dataDesejada: string | null;
    tipoEvento: string | null;
    valorCentavos: number | null;
    observacoes: string | null;
  };
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <Campo rotulo="Título" nome="titulo" required maxLength={150} defaultValue={valores?.titulo ?? ''} placeholder="Ex.: Aniversário da casa em março" />
        <Escolha rotulo="Origem" nome="origem" opcoes={origens} defaultValue={valores?.origem ?? 'indicacao'} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo rotulo="Data desejada" nome="dataDesejada" type="date" defaultValue={valores?.dataDesejada ?? ''} />
        <Campo rotulo="Tipo de evento" nome="tipoEvento" maxLength={80} defaultValue={valores?.tipoEvento ?? ''} placeholder="Ex.: rodeio, balada" />
        <Campo rotulo="Valor proposto (R$)" nome="valor" inputMode="decimal" defaultValue={valorParaCampo(valores?.valorCentavos)} placeholder="0,00" />
      </div>
      <label className="block">
        <span className="rotulo">Observações</span>
        <textarea name="observacoes" rows={3} maxLength={2000} defaultValue={valores?.observacoes ?? ''} className="campo py-2" />
      </label>
    </>
  );
}
