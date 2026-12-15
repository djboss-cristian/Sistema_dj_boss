import { obterAcesso } from '@/lib/sessao';
import { Assistant } from './Assistant';

export default async function AssistentePage() {
  const acesso = await obterAcesso();
  return <Assistant acesso={acesso} />;
}