'use client';
import { useRouter } from 'next/navigation';

export const COOKIE_ARTISTA = 'artista_ativo';

/**
 * Seletor do artista ativo no cabeçalho. Só aparece quando a agência tem mais de um artista.
 * A escolha fica num cookie (lido no servidor) e o sistema usa como filtro padrão de eventos,
 * DRE e repasses. \"Todos\" volta a mostrar a agência inteira.
 */
export function SeletorArtista({ artistas, atual }: { artistas: { id: string; nome: string }[]; atual: string }) {
  const router = useRouter();
  if (artistas.length <= 1) return null;
  return (
    <label className="flex min-w-0 items-center gap-2">
      <span className="shrink-0 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-texto-suave/70">Artista</span>
      <select
        className="campo min-w-0 py-1.5 text-sm"
        value={atual}
        onChange={(e) => {
          document.cookie = `${COOKIE_ARTISTA}=${encodeURIComponent(e.target.value)}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
          router.refresh();
        }}
        aria-label="Artista ativo"
      >
        <option value="">Todos</option>
        {artistas.map((a) => (
          <option key={a.id} value={a.id}>
            {a.nome}
          </option>
        ))}
      </select>
    </label>
  );
}
