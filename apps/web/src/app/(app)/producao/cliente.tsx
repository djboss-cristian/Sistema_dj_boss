'use client';
import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { anexarArquivoAcao, linkDoRoteiroAcao, usarModeloAcao } from './acoes';

const LADO_MAXIMO = 2000;

/** Foto grande vira JPEG de até 2000 px antes de subir (fotos de palco continuam legíveis). */
async function reduzir(arquivo: File): Promise<File> {
  if (!arquivo.type.startsWith('image/') || arquivo.size < 1024 * 1024) return arquivo;
  try {
    const imagem = await createImageBitmap(arquivo);
    const escala = Math.min(1, LADO_MAXIMO / Math.max(imagem.width, imagem.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(imagem.width * escala);
    canvas.height = Math.round(imagem.height * escala);
    canvas.getContext('2d')!.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85));
    if (!blob || blob.size >= arquivo.size) return arquivo;
    return new File([blob], arquivo.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return arquivo;
  }
}

export function EnviarAnexo({ eventoId, tipo }: { eventoId: string; tipo: string }) {
  const [estado, enviar, enviando] = useActionState(anexarArquivoAcao, {});
  const [preparando, setPreparando] = useState(false);
  const ref = useRef<HTMLFormElement>(null);

  async function aoEnviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const campo = e.currentTarget.elements.namedItem('arquivo') as HTMLInputElement;
    const arquivo = campo.files?.[0];
    const dados = new FormData();
    dados.set('eventoId', eventoId);
    dados.set('tipo', tipo);
    if (arquivo) {
      setPreparando(true);
      dados.set('arquivo', await reduzir(arquivo));
      setPreparando(false);
    }
    startTransition(() => enviar(dados));
  }

  useEffect(() => {
    if (estado.ok) ref.current?.reset();
  }, [estado]);

  const ocupado = preparando || enviando;
  return (
    <form ref={ref} onSubmit={aoEnviar} className="grid gap-2">
      <label className="block">
        <span className="rotulo">Foto ou PDF</span>
        <input name="arquivo" type="file" accept="image/*,application/pdf" required className="campo py-2" />
        <span className="ajuda mt-1 block">Rider, foto de palco, mapa. Até 10 MB.</span>
      </label>
      <button type="submit" disabled={ocupado} className="botao-secundario w-full sm:w-auto">
        {preparando ? 'Preparando a foto…' : enviando ? 'Enviando…' : 'Anexar arquivo'}
      </button>
      <p aria-live="polite" className="min-h-5 text-sm">
        {estado.erro && <span className="font-semibold text-vermelho">{estado.erro}</span>}
        {estado.ok && !estado.erro && <span className="font-semibold text-verde">{estado.ok}</span>}
      </p>
    </form>
  );
}

/** Copia um texto (link do grupo, minuta de hotel) e confirma na tela. */
export function BotaoCopiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [copiado, setCopiado] = useState(false);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      setCopiado(false);
    }
  }
  return (
    <button type="button" onClick={copiar} className="botao-secundario w-full sm:w-auto" aria-live="polite">
      {copiado ? 'Copiado' : rotulo}
    </button>
  );
}

/** Link do grupo montado com o endereço em que o sistema está aberto. */
export function LinkDoGrupo({ caminho }: { caminho: string }) {
  const [url, setUrl] = useState(caminho);
  useEffect(() => setUrl(`${window.location.origin}${caminho}`), [caminho]);
  return (
    <div className="grid gap-2">
      <input readOnly value={url} className="campo font-mono text-sm" aria-label="Link do PDF para o grupo" onFocus={(e) => e.currentTarget.select()} />
      <div className="flex flex-wrap gap-2">
        <BotaoCopiar texto={url} rotulo="Copiar link" />
        <a href={caminho} target="_blank" rel="noopener" className="botao-secundario w-full sm:w-auto">
          Abrir o PDF
        </a>
      </div>
    </div>
  );
}

/** "Usar modelo:" escolhe um modelo e copia para o campo. Se o campo já tem conteúdo, pede confirmação antes de trocar. */
export function SeletorModelo({
  eventoId,
  tipo,
  chave,
  modelos,
  temConteudo,
}: {
  eventoId: string;
  tipo: string;
  chave: string;
  modelos: { id: string; nome: string; padrao: boolean }[];
  temConteudo: boolean;
}) {
  const [estado, enviar, enviando] = useActionState(usarModeloAcao, {});
  if (modelos.length === 0) return null;

  function aoEnviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dados = new FormData(e.currentTarget);
    if (!dados.get('modeloId')) return;
    if (temConteudo && !window.confirm('Este campo já tem conteúdo. Trocar pelo modelo escolhido?')) return;
    startTransition(() => enviar(dados));
  }

  return (
    <form onSubmit={aoEnviar} className="grid gap-1">
      <input type="hidden" name="eventoId" value={eventoId} />
      <input type="hidden" name="tipo" value={tipo} />
      <input type="hidden" name="chave" value={chave} />
      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-0 flex-1">
          <span className="rotulo">Usar modelo:</span>
          <select name="modeloId" defaultValue="" className="campo">
            <option value="">Escolha…</option>
            {modelos.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
                {m.padrao ? ' (padrão)' : ''}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={enviando} className="botao-secundario w-full sm:w-auto">
          {enviando ? 'Aplicando…' : 'Aplicar'}
        </button>
      </div>
      <p aria-live="polite" className="min-h-5 text-sm">
        {estado.erro && <span className="font-semibold text-vermelho">{estado.erro}</span>}
        {estado.ok && !estado.erro && <span className="font-semibold text-pasto">{estado.ok}</span>}
      </p>
    </form>
  );
}

/** "Copiar link" do roteiro do dia: pede o link ao servidor (gera se não houver) e copia com o endereço do sistema. */
export function CopiarLinkRoteiro({ eventoId }: { eventoId: string }) {
  const [mensagem, setMensagem] = useState<{ erro?: string; ok?: string }>({});
  const [ocupado, setOcupado] = useState(false);
  async function copiar() {
    setOcupado(true);
    try {
      const r = await linkDoRoteiroAcao(eventoId);
      if (r.erro || !r.caminho) return setMensagem({ erro: r.erro ?? 'Não foi possível gerar o link. Tente de novo.' });
      const url = `${window.location.origin}${r.caminho}`;
      try {
        await navigator.clipboard.writeText(url);
        setMensagem({ ok: 'Link copiado.' });
      } catch {
        setMensagem({ ok: url });
      }
    } finally {
      setOcupado(false);
    }
  }
  return (
    <div className="grid gap-1">
      <button type="button" onClick={copiar} disabled={ocupado} className="botao-secundario w-full sm:w-auto">
        {ocupado ? 'Gerando…' : 'Copiar link'}
      </button>
      <p aria-live="polite" className="min-h-5 break-all text-sm">
        {mensagem.erro && <span className="font-semibold text-vermelho">{mensagem.erro}</span>}
        {mensagem.ok && !mensagem.erro && <span className="font-semibold text-verde">{mensagem.ok}</span>}
      </p>
    </div>
  );
}
