import { exigirAlgumRelatorio } from '@/lib/sessao';
import { abasDeRelatorios } from './abas';
import { SubNavRelatorios } from './sub-nav';

export default async function LayoutRelatorios({ children }: { children: React.ReactNode }) {
  const acesso = await exigirAlgumRelatorio();
  const abas = abasDeRelatorios(acesso);
  return (
    <>
      {abas.length > 1 && <SubNavRelatorios abas={abas} />}
      {children}
    </>
  );
}
