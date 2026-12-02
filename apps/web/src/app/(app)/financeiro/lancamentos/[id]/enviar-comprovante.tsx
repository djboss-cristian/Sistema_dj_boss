'use client';
import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { anexarComprovante } from '../../acoes';

const LADO_MAXIMO = 1600;

/** Foto grande vira JPEG de até 1600 px antes de subir: mais rápido no 4G e cabe no limite. */
async function reduzir(arquivo: File): Promise<File> {
  if (!arquivo.type.startsWith('image/') || arquivo.size < 800 * 1024) return arquivo;
  try {
    const imagem = await createImageBitmap(arquivo);
    const escala = Math.min(1, LADO_MAXIMO / Math.max(imagem.width, imagem.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(imagem.width * escala);
    canvas.height = Math.round(imagem.height * escala);
    canvas.getContext('2d')!.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.82));
    if (!blob || blob.size >= arquivo.size) return arquivo;
    return new File([blob], arquivo.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return arquivo; // formato que o navegador não abre (ex.: HEIC fora do iPhone): envia como está
  }
}

export function EnviarComprovante({ lancamentoId }: { lancamentoId: string }) {
  const [estado, enviar, enviando] = useActionState(anexarComprovante, {});
  const [preparando, setPreparando] = useState(false);
  const ref = useRef<HTMLFormElement>(null);

  async function aoEnviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const campo = e.currentTarget.elements.namedItem('arquivo') as HTMLInputElement;
    const arquivo = campo.files?.[0];
    const dados = new FormData();
    dados.set('id', lancamentoId);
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
    <form ref={ref} onSubmit={aoEnviar} className="grid gap-3">
      <label className="block">
        <span className="rotulo">Foto ou PDF do comprovante</span>
        <input name="arquivo" type="file" accept="image/*,application/pdf" required className="campo py-2" />
        <span className="ajuda mt-1 block">No celular, dá para tirar a foto na hora. Até 5 MB.</span>
      </label>
      <div className="grid gap-2">
        <button type="submit" disabled={ocupado} className="botao-secundario w-full sm:w-auto">
          {preparando ? 'Preparando a foto…' : enviando ? 'Enviando…' : 'Anexar comprovante'}
        </button>
        <p aria-live="polite" className="min-h-5 text-sm">
          {estado.erro && <span className="font-semibold text-vermelho">{estado.erro}</span>}
          {estado.ok && !estado.erro && <span className="font-semibold text-pasto">{estado.ok}</span>}
        </p>
      </div>
    </form>
  );
}
