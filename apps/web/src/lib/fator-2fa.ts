/**
 * Escolha do fator TOTP no login (dois fatores).
 * Regra: só fatores VERIFICADOS servem para pedir código; entre eles, o MAIS RECENTE
 * (createdAt maior) é o que o app autenticador do usuário mostra hoje. Fator antigo
 * verificado antes de recadastrar fica para trás e não é mais escolhido.
 * Função pura para ser testada sem navegador.
 */
export interface FatorTotp {
  id: string;
  status: 'verified' | 'unverified';
  createdAt?: string | null;
  /** O supabase-js entrega created_at (snake_case); aceitamos os dois. */
  created_at?: string | null;
}

export function escolherFatorTotp(fatores: FatorTotp[] | null | undefined): FatorTotp | null {
  const verificados = (fatores ?? []).filter((f) => f.status === 'verified');
  if (verificados.length === 0) return null;
  const quando = (f: FatorTotp) => {
    const data = f.createdAt ?? f.created_at;
    const t = data ? Date.parse(data) : NaN;
    return Number.isFinite(t) ? t : 0;
  };
  return [...verificados].sort((a, b) => quando(b) - quando(a))[0]!;
}

/** Mensagem de erro do 2FA: distingue código errado/vencido de fator inexistente. */
export function mensagemErro2fa(error: { message?: string } | null): string {
  const m = (error?.message ?? '').toLowerCase();
  if (!m) return '';
  if (m.includes('expired') || m.includes('invalid') || m.includes('code')) {
    return 'Código incorreto ou vencido. Use os 6 números do código ATUAL do app (ele muda a cada 30 s) e confira se a hora do celular está automática.';
  }
  if (m.includes('factor') || m.includes('not found')) {
    return 'O app autenticador não está mais ligado a esta conta. Deixe o administrador remover o fator antigo no painel e cadastre de novo.';
  }
  return 'Não foi possível confirmar agora. Tente de novo em instantes.';
}
