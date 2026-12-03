import Link from 'next/link';

const ABAS = [
  { href: '/crm', texto: 'Clientes' },
  { href: '/crm/funil', texto: 'Funil' },
  { href: '/crm/caches', texto: 'Cachês' },
  { href: '/crm/painel', texto: 'Painel' },
  { href: '/crm/simulador', texto: 'Simulador' },
  { href: '/crm/dobras', texto: 'Dobras' },
  { href: '/crm/reativacao', texto: 'Reativação' },
  { href: '/crm/vendas', texto: 'Minhas vendas' },
  { href: '/crm/metas', texto: 'Metas' },
] as const;

/** Navegação entre as telas do CRM. */
export function AbasCrm({ atual }: { atual: (typeof ABAS)[number]['href'] }) {
  return (
    <nav aria-label="Telas do CRM" className="mb-4 flex flex-wrap gap-2">
      {ABAS.map((a) => (
        <Link
          key={a.href}
          href={a.href}
          aria-current={a.href === atual ? 'page' : undefined}
          className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${
            a.href === atual ? 'border-couro bg-couro text-sobre-couro' : 'border-borda hover:bg-superficie-2'
          }`}
        >
          {a.texto}
        </Link>
      ))}
    </nav>
  );
}

/** Etiqueta colorida: a cor vem do cadastro; o texto fica sempre legível sobre ela. */
export function Etiqueta({ nome, cor }: { nome: string; cor: string }) {
  const r = parseInt(cor.slice(1, 3), 16);
  const g = parseInt(cor.slice(3, 5), 16);
  const b = parseInt(cor.slice(5, 7), 16);
  const clara = (r * 299 + g * 587 + b * 114) / 1000 > 150;
  return (
    <span
      className="inline-flex rounded-full px-2 py-0.5 text-xs font-semibold"
      style={{ backgroundColor: cor, color: clara ? '#1d1712' : '#fdfaf5' }}
    >
      {nome}
    </span>
  );
}

/** "Cadastro 60%": barra curta com o número ao lado. */
export function BarraCompletude({ percentual }: { percentual: number }) {
  const cor = percentual >= 80 ? 'bg-verde' : percentual >= 50 ? 'bg-amarelo' : 'bg-vermelho';
  return (
    <span className="flex items-center gap-2" title={`Cadastro ${percentual}% completo`}>
      <span className="h-2 flex-1 overflow-hidden rounded-full bg-superficie-2" aria-hidden>
        <span className={`block h-full ${cor}`} style={{ width: `${percentual}%` }} />
      </span>
      <span className="shrink-0 whitespace-nowrap text-right text-sm text-texto-suave">Cadastro {percentual}%</span>
    </span>
  );
}
