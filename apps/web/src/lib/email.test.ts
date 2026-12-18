import { describe, expect, it, vi } from 'vitest';
// O módulo real é só uma trava do Next (nunca roda no navegador); no teste ele não existe.
vi.mock('server-only', () => ({}));
import { enderecoDoSistema, enviarEmail, RESEND_URL } from './email';

const env = { RESEND_API_KEY: 'chave-teste', EMAIL_REMETENTE: 'avisos@djboss.com.br' };
const email = { para: [' Dona@Exemplo.test ', 'outro@exemplo.test'], assunto: 'Aviso', texto: 'Olá' };

function buscarFalso(status: number, corpo: unknown = { id: 'em_123' }) {
  const chamadas: { url: string; init: { method: string; headers: Record<string, string>; body: string } }[] = [];
  const buscar = async (url: string, init: { method: string; headers: Record<string, string>; body: string }) => {
    chamadas.push({ url, init });
    return { ok: status >= 200 && status < 300, status, json: async () => corpo };
  };
  return { buscar, chamadas };
}

describe('envio de e-mail (Resend)', () => {
  it('sem chave ou remetente, não envia e explica', async () => {
    const r = await enviarEmail(email, {}, buscarFalso(200).buscar);
    expect(r.enviado).toBe(false);
    expect(r.motivo).toMatch(/não configurado/);
    expect((await enviarEmail(email, { RESEND_API_KEY: 'x' }, buscarFalso(200).buscar)).motivo).toMatch(/não configurado/);
  });

  it('chama a Resend com remetente, destinatários limpos (sem repetir) e a chave no cabeçalho', async () => {
    const { buscar, chamadas } = buscarFalso(200);
    const r = await enviarEmail({ ...email, para: [...email.para, 'dona@exemplo.test'] }, env, buscar);
    expect(r).toEqual({ enviado: true, id: 'em_123' });
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]!.url).toBe(RESEND_URL);
    expect(chamadas[0]!.init.headers.Authorization).toBe('Bearer chave-teste');
    const corpo = JSON.parse(chamadas[0]!.init.body);
    expect(corpo.from).toBe('avisos@djboss.com.br');
    expect(corpo.to).toEqual(['dona@exemplo.test', 'outro@exemplo.test']);
    expect(corpo.subject).toBe('Aviso');
    expect(corpo.text).toBe('Olá');
  });

  it('destinatários inválidos são descartados; sem nenhum, não envia', async () => {
    const r = await enviarEmail({ ...email, para: ['sem-arroba', ''] }, env, buscarFalso(200).buscar);
    expect(r.enviado).toBe(false);
    expect(r.motivo).toMatch(/destinatário/);
  });

  it('resposta de erro da Resend não vira sucesso', async () => {
    const r = await enviarEmail(email, env, buscarFalso(422).buscar);
    expect(r).toEqual({ enviado: false, motivo: 'A Resend respondeu 422.' });
  });

  it('falha de rede é tratada', async () => {
    const r = await enviarEmail(email, env, async () => {
      throw new Error('offline');
    });
    expect(r.enviado).toBe(false);
    expect(r.motivo).toMatch(/rede/);
  });

  it('o endereço do sistema vem do ambiente', () => {
    expect(enderecoDoSistema({ NEXT_PUBLIC_SITE_URL: 'https://app.djboss.com.br/' })).toBe('https://app.djboss.com.br');
    expect(enderecoDoSistema({ VERCEL_URL: 'x.vercel.app' })).toBe('https://x.vercel.app');
    expect(enderecoDoSistema({})).toBe('https://sistema-dj-boss.vercel.app');
  });
});
