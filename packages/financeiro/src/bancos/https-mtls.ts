/** Requisição HTTPS com certificado do cliente (mTLS), exigido pelas APIs bancárias PJ. */
import { request } from 'node:https';

/** Aceita o PEM direto ou em base64 (mais fácil de colocar numa variável de ambiente). */
export function pem(valor: string | undefined): string | undefined {
  if (!valor) return undefined;
  if (valor.includes('-----BEGIN')) return valor.replace(/\\n/g, '\n');
  return Buffer.from(valor, 'base64').toString('utf8');
}

export function requisitar(
  url: string,
  o: { metodo?: string; cabecalhos?: Record<string, string>; corpo?: string; cert?: string; key?: string },
): Promise<{ status: number; texto: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      { method: o.metodo ?? 'GET', headers: o.cabecalhos, cert: o.cert, key: o.key, timeout: 30_000 },
      (res) => {
        let texto = '';
        res.setEncoding('utf8');
        res.on('data', (c: string) => (texto += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, texto }));
      },
    );
    req.on('timeout', () => req.destroy(new Error('O banco não respondeu a tempo.')));
    req.on('error', reject);
    if (o.corpo) req.write(o.corpo);
    req.end();
  });
}
