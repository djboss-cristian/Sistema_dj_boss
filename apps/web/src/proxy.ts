import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { CABECALHO_ENTRADA, ehEntradaNoInicio } from './lib/tela-inicial';

/**
 * /ficha-grupo: link do PDF da versão do grupo (sem login; vale até 7 dias depois do show).
 * /roteiro: link do PDF do roteiro do dia (sem login; vale até 7 dias depois do show).
 * /agenda: assinatura de calendário (.ics) pessoal, com link secreto e sem valores (o ver no app é /eventos).
 * /lead: formulário público de pedido de orçamento (limite por origem e campo isca em @djboss/crm).
 */
const PUBLICAS = ['/entrar', '/configuracao-pendente', '/offline', '/ficha-grupo', '/roteiro', '/agenda', '/lead', '/api/avisos/enviar', '/api/lixeira/limpar'];
// /api/avisos/enviar e /api/lixeira/limpar: rotinas agendadas; exigem o segredo CRON_SECRET no cabeçalho.

/**
 * Renova a sessão do Supabase a cada requisição e manda quem não entrou para /entrar.
 * Checagem otimista: a regra de acesso de verdade é aplicada no servidor (lib/sessao.ts).
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const caminho = request.nextUrl.pathname;
  const publica = PUBLICAS.some((p) => caminho === p || caminho.startsWith(`${p}/`));

  if (!url || !chave) {
    return publica ? NextResponse.next() : NextResponse.redirect(new URL('/configuracao-pendente', request.url));
  }

  // Abertura de "/" pelo navegador: o layout do app leva à "Tela inicial" da pessoa (Minhas configurações).
  // O cabeçalho vindo de fora é descartado; só o proxy o põe.
  const entrada = ehEntradaNoInicio(request.method, caminho, request.headers);
  const cabecalhos = () => {
    const h = new Headers(request.headers);
    h.delete(CABECALHO_ENTRADA);
    if (entrada) h.set(CABECALHO_ENTRADA, '1');
    return h;
  };
  let resposta = NextResponse.next({ request: { headers: cabecalhos() } });
  const supabase = createServerClient(url, chave, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(lista) {
        for (const { name, value } of lista) request.cookies.set(name, value);
        resposta = NextResponse.next({ request: { headers: cabecalhos() } });
        for (const { name, value, options } of lista) resposta.cookies.set(name, value, options);
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && !publica) {
    return NextResponse.redirect(new URL('/entrar', request.url));
  }
  return resposta;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icone|marca/|manifest.webmanifest|sw.js|offline.html).*)'],
};
