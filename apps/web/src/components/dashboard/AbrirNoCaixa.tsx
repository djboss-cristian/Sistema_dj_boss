import type { Escopo } from '@djboss/financeiro';
import { abrirCaixaAcao } from '@/app/(app)/financeiro/acoes-gerais';

export function AbrirNoCaixa({
  escopo,
  destino,
  children,
  className,
}: {
  escopo: Escopo;
  destino: string;
  children: React.ReactNode;
  className: string;
}) {
  return (
    <form action={abrirCaixaAcao} className="contents">
      <input type="hidden" name="escopo" value={escopo} />
      <input type="hidden" name="destino" value={destino} />
      <button type="submit" className={className}>
        {children}
      </button>
    </form>
  );
}
