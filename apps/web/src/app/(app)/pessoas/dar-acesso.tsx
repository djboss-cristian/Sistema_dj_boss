import type { PerfilAcesso } from '@djboss/core';
import { Escolha, Formulario } from '@/components/formulario';
import { darAcessoAcao } from './acoes';

/** "Dar acesso": só com a ficha completa. O administrador escolhe o perfil e o convite sai por e-mail. */
export function DarAcesso({ id, faltando, perfis }: { id: string; faltando: string[]; perfis: PerfilAcesso[] }) {
  const incompleta = faltando.length > 0;
  return (
    <section className="painel mt-6">
      <h2 className="text-xl font-bold">Dar acesso ao sistema</h2>
      {incompleta ? (
        <p className="ajuda mt-1">Complete a ficha antes de dar acesso. Falta: {faltando.join(', ')}.</p>
      ) : (
        <p className="ajuda mt-1">O perfil define o que a pessoa vê. O convite de login vai para o e-mail da ficha.</p>
      )}
      <fieldset disabled={incompleta} className="mt-4 grid gap-3 disabled:opacity-60">
        <Formulario acao={darAcessoAcao} rotulo="Dar acesso" rotuloEnviando="Criando acesso…" limparAoSalvar={false}>
          <input type="hidden" name="id" value={id} />
          <Escolha rotulo="Perfil" nome="perfilId" opcoes={perfis.map((p) => ({ valor: p.id, texto: p.nome }))} />
        </Formulario>
      </fieldset>
    </section>
  );
}
