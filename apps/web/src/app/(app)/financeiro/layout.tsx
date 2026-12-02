import { sincronizarRecorrentes } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { exigirModulo } from '@/lib/sessao';
import { SubNavFinanceiro } from './sub-nav';

export default async function LayoutFinanceiro({ children }: { children: React.ReactNode }) {
  const acesso = await exigirModulo('financeiro');
  // Completa os meses das despesas fixas até o horizonte (mês atual + 12). Não duplica.
  try {
    await sincronizarRecorrentes(db(), acesso.usuarioId);
  } catch (e) {
    console.error('Falha ao gerar despesas recorrentes', e);
  }
  return (
    <>
      <SubNavFinanceiro />
      {children}
    </>
  );
}
