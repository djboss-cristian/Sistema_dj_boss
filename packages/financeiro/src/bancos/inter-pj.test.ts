import { describe, expect, it } from 'vitest';
import { converterTransacaoInter, interConfigurado } from './inter-pj';
import { integracoesConfiguradas } from './index';

describe('Inter Empresas PJ', () => {
  it('sem chaves fica desconfigurado', () => {
    expect(interConfigurado({})).toBe(false);
    expect(interConfigurado({ INTER_CLIENT_ID: 'a', INTER_CLIENT_SECRET: 'b', INTER_CERT: 'c' })).toBe(false);
    expect(interConfigurado({ INTER_CLIENT_ID: 'a', INTER_CLIENT_SECRET: 'b', INTER_CERT: 'c', INTER_KEY: 'd' })).toBe(true);
  });

  it('crédito entra positivo e débito negativo', () => {
    const credito = converterTransacaoInter({ idTransacao: 't1', dataTransacao: '2026-12-10', tipoOperacao: 'C', valor: 1500.5, titulo: 'Pix recebido' });
    expect(credito).toMatchObject({ idExterno: 't1', data: '2026-12-10', valorCentavos: 150050, descricao: 'Pix recebido', ehCartao: false });
    const debito = converterTransacaoInter({ dataTransacao: '2026-12-10', tipoOperacao: 'D', valor: '89.90', descricao: 'Energia' });
    expect(debito!.valorCentavos).toBe(-8990);
    expect(debito!.idExterno).toBe('2026-12-10|D|8990|Energia');
  });

  it('descarta data inválida ou valor zero', () => {
    expect(converterTransacaoInter({ dataTransacao: '10/12/2026', tipoOperacao: 'C', valor: 10 })).toBeNull();
    expect(converterTransacaoInter({ dataTransacao: '2026-12-10', tipoOperacao: 'C', valor: 0 })).toBeNull();
  });

  it('integracoesConfiguradas reflete o ambiente', () => {
    expect(integracoesConfiguradas({})).toEqual({ pluggy: false, sicredi_pj: false, inter_pj: false, ofx: true, csv: true });
    expect(integracoesConfiguradas({ INTER_CLIENT_ID: 'a', INTER_CLIENT_SECRET: 'b', INTER_CERT: 'c', INTER_KEY: 'd' }).inter_pj).toBe(true);
  });
});
