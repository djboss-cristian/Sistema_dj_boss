import type { Metadata } from 'next';
import { tem } from '@djboss/core';
import { listarClientes, listarModelosMensagem } from '@djboss/crm';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { db } from '@/lib/db';
import { exigirModulo } from '@/lib/sessao';
import { AbasCrm } from '../componentes';
import { ModelosDeMensagem, PrepararEnvio } from './controles';

export const metadata: Metadata = { title: 'Mensagens' };

export default async function PaginaMensagens() {
  const acesso = await exigirModulo('crm');
  // Quem só vê o CRM consulta os modelos; preparar e registrar o envio exige editar.
  const editar = tem(acesso, 'crm', 'editar');
  const [clientes, modelos] = await Promise.all([listarClientes(db(), acesso), listarModelosMensagem(db(), acesso)]);

  return (
    <>
      <CabecalhoPagina
        titulo="Mensagens"
        ajuda="Modelos prontos para WhatsApp, um cliente por vez: o texto é montado com os dados do show ou da negociação e o envio fica registrado na linha do tempo."
      />
      <AbasCrm atual="/crm/mensagens" />
      <div className="grid gap-4">
        {editar ? (
          <PrepararEnvio clientes={clientes.map((c) => ({ id: c.id, nome: c.nome }))} modelos={modelos} />
        ) : (
          <p className="painel text-texto-suave">Só quem edita o CRM pode enviar mensagens. Os modelos estão abaixo.</p>
        )}
        {editar ? (
          <ModelosDeMensagem modelos={modelos} />
        ) : (
          <section className="painel" aria-labelledby="t-modelos-leitura">
            <h2 id="t-modelos-leitura" className="text-xl font-bold">
              Modelos
            </h2>
            <ul className="mt-2 divide-y divide-borda">
              {modelos.map((m) => (
                <li key={m.id} className="py-2">
                  <p className="font-semibold">{m.nome}</p>
                  <p className="text-sm text-texto-suave">{m.texto}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
