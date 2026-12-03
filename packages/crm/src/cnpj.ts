/**
 * Consulta de CNPJ na BrasilAPI (dados públicos da Receita Federal).
 * Só o CNPJ sai do sistema; nenhum outro dado do cliente é enviado.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '@djboss/db';
import { cliente } from '@djboss/db/schema';
import { executarComo, exigir, type Acesso } from '@djboss/core';
import { obterFicha } from './clientes';
import { limparCnpj } from './regras';

export type Buscar = (url: string, init?: RequestInit) => Promise<Response>;

export interface DadosReceita {
  razaoSocial: string | null;
  fantasia: string | null;
  situacaoCadastral: string | null;
  atividadePrincipal: string | null;
  dataAbertura: string | null;
  endereco: string | null;
  cidade: string | null;
  uf: string | null;
}

const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);

/** "SAO JOSE DOS PINHAIS" vira "Sao Jose dos Pinhais". */
function capitalizar(t: string | null | undefined): string | null {
  const s = (t ?? '').trim();
  if (!s) return null;
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((p, i) => (i > 0 && MINUSCULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(' ');
}

const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const ERRO_FALHA = 'Não foi possível consultar o CNPJ agora. Preencha à mão ou tente mais tarde.';

export async function consultarCnpj(cnpjInformado: string, buscar: Buscar = fetch): Promise<DadosReceita> {
  const cnpj = limparCnpj(cnpjInformado);
  if (!cnpj) throw new Error('Informe o CNPJ.');
  let r: Response;
  try {
    r = await buscar(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json', 'user-agent': 'DJBossSistema/1.0' } });
  } catch {
    throw new Error(ERRO_FALHA);
  }
  if (r.status === 404) throw new Error('CNPJ não encontrado na Receita. Confira os números.');
  if (!r.ok) throw new Error(ERRO_FALHA);
  let d: Record<string, unknown>;
  try {
    d = (await r.json()) as Record<string, unknown>;
  } catch {
    throw new Error(ERRO_FALHA);
  }

  const rua = [capitalizar(texto(d.descricao_tipo_de_logradouro)), capitalizar(texto(d.logradouro))].filter(Boolean).join(' ');
  const cep = texto(d.cep)?.replace(/\D/g, '');
  const endereco = rua
    ? `${[rua, texto(d.numero), capitalizar(texto(d.complemento))].filter(Boolean).join(', ')}${texto(d.bairro) ? ` - ${capitalizar(texto(d.bairro))}` : ''}${
        cep?.length === 8 ? `, CEP ${cep.slice(0, 5)}-${cep.slice(5)}` : ''
      }`
    : null;
  const data = texto(d.data_inicio_atividade);
  return {
    razaoSocial: texto(d.razao_social),
    fantasia: texto(d.nome_fantasia),
    situacaoCadastral: texto(d.descricao_situacao_cadastral),
    atividadePrincipal: texto(d.cnae_fiscal_descricao),
    dataAbertura: data && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : null,
    endereco,
    cidade: capitalizar(texto(d.municipio)),
    uf: texto(d.uf)?.toUpperCase().slice(0, 2) ?? null,
  };
}

/**
 * Consulta o CNPJ do cadastro e preenche a ficha. Dados da Receita são sempre atualizados;
 * endereço, cidade, UF e nome fantasia só entram se estiverem vazios (não apaga o que o vendedor digitou).
 */
export async function aplicarConsultaCnpj(db: Db, a: Acesso, clienteId: string, buscar: Buscar = fetch): Promise<DadosReceita> {
  exigir(a, 'crm', 'editar');
  const { cliente: c } = await obterFicha(db, a, clienteId);
  if (!c.cnpj) throw new Error('Informe o CNPJ no cadastro antes de consultar.');
  const d = await consultarCnpj(c.cnpj, buscar);
  await executarComo(db, a.usuarioId, (tx) =>
    tx
      .update(cliente)
      .set({
        tipoPessoa: 'pj',
        razaoSocial: d.razaoSocial,
        situacaoCadastral: d.situacaoCadastral,
        atividadePrincipal: d.atividadePrincipal,
        dataAbertura: d.dataAbertura,
        fantasia: c.fantasia ?? d.fantasia,
        endereco: c.endereco ?? d.endereco,
        cidade: c.cidade ?? d.cidade,
        uf: c.uf ?? d.uf,
        consultaCnpjEm: new Date(),
        atualizadoPor: a.usuarioId,
        atualizadoEm: new Date(),
      })
      .where(eq(cliente.id, clienteId)),
  );
  return d;
}
