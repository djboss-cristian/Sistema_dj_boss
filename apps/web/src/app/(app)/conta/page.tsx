import type { Metadata } from 'next';
import {
  NOMES_TIPO_AVISO,
  TIPOS_DE_AVISO,
  ehAdministrador,
  limiteDeInatividade,
  lerMinhasPreferencias,
  nomesDoUsuario,
  opcoesDeInatividade,
} from '@djboss/core';
import { CabecalhoPagina } from '@/components/cabecalho-pagina';
import { Campo, Escolha, Formulario } from '@/components/formulario';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { limitesDeSessao } from '@/lib/limites-sessao';
import { obterAcesso } from '@/lib/sessao';
import { salvarAvisosAcao, salvarUsoAcao } from './acoes';
import { SairDosOutros, TrocarApp2FA, TrocarSenha } from './seguranca';

export const metadata: Metadata = { title: 'Minhas configurações' };

const rotuloMinutos = (m: number) => (m < 60 ? `${m} minutos` : m === 60 ? '1 hora' : `${m / 60} horas`);

export default async function PaginaMinhaConta() {
  const acesso = await obterAcesso();
  const cfg = await limitesDeSessao();
  const p = await lerMinhasPreferencias(db(), acesso, { cfg, minutosPadrao: env.minutosInatividade });
  const nomes = nomesDoUsuario(acesso.nome);
  const opcoes = opcoesDeInatividade(acesso, cfg);
  const limite = limiteDeInatividade(acesso, cfg);

  return (
    <>
      <CabecalhoPagina titulo="Minhas configurações" ajuda={`${nomes.completo}${ehAdministrador(acesso) ? ' · administrador' : ''}. O que você muda aqui vale só para você.`} />

      <div className="grid gap-4">
        <section className="painel" aria-labelledby="t-uso">
          <h2 id="t-uso" className="text-lg font-bold">
            Uso e aparência
          </h2>
          <Formulario acao={salvarUsoAcao} rotulo="Salvar preferências" limparAoSalvar={false} className="mt-3 grid gap-4 sm:grid-cols-2">
            <Escolha
              rotulo="Bloquear depois de"
              nome="minutos_inatividade"
              defaultValue={String(p.minutos_inatividade)}
              opcoes={opcoes.map((m) => ({ valor: String(m), texto: `${rotuloMinutos(m)} sem uso` }))}
              ajuda={`O máximo para você é ${rotuloMinutos(limite)}.`}
            />
            <Escolha
              rotulo="Tela inicial"
              nome="tela_inicial"
              defaultValue={p.tela_inicial}
              opcoes={[
                { valor: 'painel', texto: 'Painel do dia' },
                { valor: 'eventos', texto: 'Eventos e agenda' },
                { valor: 'financeiro', texto: 'Financeiro' },
              ]}
              ajuda="Ao abrir o app. O Painel do dia continua no menu."
            />
            <Escolha
              rotulo="Caixa que abre primeiro"
              nome="escopo_inicial"
              defaultValue={p.escopo_inicial}
              opcoes={[
                { valor: 'pj', texto: 'Empresa (PJ)' },
                { valor: 'pf', texto: 'Pessoal (PF)' },
              ]}
              ajuda="No Financeiro, a cada vez que você abre o app."
            />
            <Escolha
              rotulo="Agenda"
              nome="agenda_vista"
              defaultValue={p.agenda_vista}
              opcoes={[
                { valor: 'calendario', texto: 'Calendário' },
                { valor: 'cascata', texto: 'Lista em cascata' },
              ]}
            />
            <Escolha
              rotulo="Tamanho do texto"
              nome="tamanho_texto"
              defaultValue={p.tamanho_texto}
              opcoes={[
                { valor: 'normal', texto: 'Normal' },
                { valor: 'grande', texto: 'Grande' },
              ]}
            />
            <Escolha
              rotulo="Densidade"
              nome="densidade"
              defaultValue={p.densidade}
              opcoes={[
                { valor: 'confortavel', texto: 'Confortável' },
                { valor: 'compacta', texto: 'Compacta' },
              ]}
            />
            <label className="flex min-h-11 cursor-pointer items-center gap-2 sm:col-span-2">
              <input type="checkbox" name="ocultar_saldos" defaultChecked={p.ocultar_saldos} className="h-5 w-5 accent-acento" />
              Abrir com os saldos ocultos
            </label>
          </Formulario>
        </section>

        <section className="painel" aria-labelledby="t-avisos">
          <h2 id="t-avisos" className="text-lg font-bold">
            Avisos
          </h2>
          <p className="ajuda mt-1">Escolha o que receber, por onde e em que horário ficar em silêncio.</p>
          <Formulario acao={salvarAvisosAcao} rotulo="Salvar avisos" limparAoSalvar={false} className="mt-3 grid gap-4">
            <fieldset className="grid gap-1">
              <legend className="rotulo">O que avisar</legend>
              {TIPOS_DE_AVISO.map((t) => (
                <label key={t} className="flex min-h-11 cursor-pointer items-center gap-2">
                  <input type="checkbox" name={`tipo_${t}`} defaultChecked={p.avisos.tipos.includes(t)} className="h-5 w-5 accent-acento" />
                  {NOMES_TIPO_AVISO[t]}
                </label>
              ))}
            </fieldset>
            <fieldset className="grid gap-1">
              <legend className="rotulo">Por onde</legend>
              <label className="flex min-h-11 cursor-pointer items-center gap-2">
                <input type="checkbox" name="canal_push" defaultChecked={p.avisos.canais.includes('push')} className="h-5 w-5 accent-acento" />
                Notificação no aparelho
              </label>
              <label className="flex min-h-11 cursor-pointer items-center gap-2">
                <input type="checkbox" name="canal_email" defaultChecked={p.avisos.canais.includes('email')} className="h-5 w-5 accent-acento" />
                E-mail (ainda não enviamos; a escolha fica guardada)
              </label>
            </fieldset>
            <div className="grid grid-cols-2 gap-4">
              <Campo rotulo="Silêncio a partir das" nome="silencioDe" type="time" required defaultValue={p.avisos.silencioDe} />
              <Campo rotulo="Silêncio até as" nome="silencioAte" type="time" required defaultValue={p.avisos.silencioAte} />
            </div>
            <p className="ajuda -mt-2">Se os dois horários forem iguais, não há silêncio.</p>
          </Formulario>
        </section>

        <section className="painel" aria-labelledby="t-seguranca">
          <h2 id="t-seguranca" className="text-lg font-bold">
            Segurança
          </h2>
          <div className="mt-3 grid gap-6">
            <div>
              <h3 className="font-semibold">Trocar senha</h3>
              <div className="mt-2 max-w-md">
                <TrocarSenha />
              </div>
            </div>
            <div>
              <h3 className="font-semibold">Aparelhos</h3>
              <p className="ajuda mb-2">Desconecta todos os aparelhos, menos este. Eles pedem login de novo.</p>
              <SairDosOutros />
            </div>
            <div>
              <h3 className="font-semibold">App autenticador</h3>
              <p className="ajuda mb-2">Trocou de celular? Confirme o código atual e cadastre o novo app em seguida.</p>
              <div className="max-w-md">
                <TrocarApp2FA />
              </div>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
