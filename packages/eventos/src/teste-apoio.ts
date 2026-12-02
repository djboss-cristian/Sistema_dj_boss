import { carregarAcesso, criarUsuario } from '@djboss/core';
import { montarCenario as montarCenarioFinanceiro } from '../../financeiro/src/teste-apoio';

/** Cenário do financeiro mais uma pessoa da produção e um segundo vendedor. Dados fictícios. */
export async function montarCenario() {
  const c = await montarCenarioFinanceiro();
  const producao = await carregarAcesso(
    c.db,
    await criarUsuario(c.db, c.dono, { nome: 'Prod Exemplo', email: 'prod@exemplo.test', papel: 'producao' }),
  );
  const vendedor2 = await carregarAcesso(
    c.db,
    await criarUsuario(c.db, c.dono, { nome: 'Vend Dois', email: 'vend2@exemplo.test', papel: 'vendedor' }),
  );
  return { ...c, producao, vendedor2 };
}

/** Show verde de exemplo: sábado 06/03/2027, repasse na quarta 10/03/2027. */
export const SHOW_VERDE = {
  nome: 'Rodeio Exemplo',
  data: '2027-03-06',
  inicio: '22:00',
  fim: '23:30',
  cidade: 'Cidade Exemplo',
  uf: 'SP',
  contratante: 'Contratante Fictício',
  cacheCentavos: 1000000,
  status: 'verde' as const,
};
