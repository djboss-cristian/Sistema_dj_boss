'use server';
import { headers } from 'next/headers';
import { chaveDeEnvio, receberLead } from '@djboss/crm';
import { hojeEmSaoPaulo } from '@djboss/financeiro';
import { db } from '@/lib/db';
import { rodar, texto, type Resultado } from '@/lib/acao';

/** Formulário público: não exige login. O IP só entra como resumo (hash) com o dia, para os limites de envio. */
export async function enviarLeadAcao(_: Resultado, f: FormData): Promise<Resultado> {
  const h = await headers();
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip')?.trim() || 'sem-ip';
  const hoje = hojeEmSaoPaulo();
  return rodar(async () => {
    await receberLead(
      db(),
      {
        nome: texto(f, 'nome'),
        cidade: texto(f, 'cidade'),
        uf: texto(f, 'uf'),
        dataDesejada: texto(f, 'dataDesejada'),
        tipoEvento: texto(f, 'tipoEvento'),
        whatsapp: texto(f, 'whatsapp'),
        site: texto(f, 'site'),
      },
      { chave: chaveDeEnvio(ip, hoje) },
    );
    return 'Recebido! Vamos chamar você no WhatsApp para conversar sobre a data.';
  });
}
