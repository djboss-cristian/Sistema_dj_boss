/**
 * Preferências de abertura (Minhas configurações): "Tela inicial" e "Caixa inicial".
 * Funções puras, usadas pelo proxy e pelos layouts (sem acesso a banco nem a cookies aqui).
 */

/** Cabeçalho que o proxy põe na abertura de "/" pelo navegador; o layout do app lê e redireciona. */
export const CABECALHO_ENTRADA = 'x-djb-entrada';

/**
 * Abertura de "/" pelo navegador (endereço digitado, favorito, app instalado, recarregar, volta do login),
 * e não navegação por dentro do app. Clicar em "Painel do dia" no menu é navegação do app (cabeçalho `rsc`),
 * então o Painel continua acessível e não há volta em círculo.
 */
export function ehEntradaNoInicio(metodo: string, caminho: string, cabecalhos: Headers): boolean {
  if (metodo !== 'GET' || caminho !== '/') return false;
  if (cabecalhos.has('rsc') || cabecalhos.has('next-router-prefetch') || cabecalhos.has('next-action')) return false;
  const destino = cabecalhos.get('sec-fetch-dest');
  return !destino || destino === 'document';
}

/** Caixa do Financeiro: o escolhido nesta sessão (cookie) ou, sem escolha, o "Caixa inicial" das preferências. */
export function escopoInicial(cookie: string | undefined, preferencia: 'pj' | 'pf'): 'pj' | 'pf' {
  return cookie === 'pj' || cookie === 'pf' ? cookie : preferencia;
}
