'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  descartarCupomGuardado,
  ehFalhaDeRede,
  enviarFilaCupons,
  enviarFoto,
  EVENTO_FILA_CUPONS,
  guardarCupom,
  lerFilaCupons,
  type CupomGuardado,
} from './fila-cupons';

const LADO_MAXIMO = 1280;
const QUALIDADE = 0.7;
const MSG_GUARDADO = 'Guardado no aparelho. Envia sozinho quando a internet voltar.';

/** SHA-256 do arquivo original, em hexadecimal: a mesma foto enviada duas vezes não é lida de novo. */
async function hashDoArquivo(arquivo: Blob): Promise<string> {
  const resumo = await crypto.subtle.digest('SHA-256', await arquivo.arrayBuffer());
  return [...new Uint8Array(resumo)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const MSG_NAO_ABRE = 'Não foi possível abrir essa foto. Tire a foto de novo ou use JPEG.';

/**
 * Reduz para no máximo 1280 px no lado maior, em JPEG 0,7, antes de enviar e de ler.
 * Foto que o navegador não abre (ex.: HEIC fora do iPhone): null. O original nunca sobe sem reduzir.
 */
async function reduzir(arquivo: File): Promise<Blob | null> {
  try {
    const imagem = await createImageBitmap(arquivo);
    const escala = Math.min(1, LADO_MAXIMO / Math.max(imagem.width, imagem.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(imagem.width * escala);
    canvas.height = Math.round(imagem.height * escala);
    canvas.getContext('2d')!.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    imagem.close();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', QUALIDADE));
    return blob;
  } catch {
    return null;
  }
}

type Mensagem = { tipo: 'ok' | 'erro' | 'guardado'; texto: string } | null;

export function EnviarCupom({ usuarioId }: { usuarioId: string }) {
  const [mensagem, setMensagem] = useState<Mensagem>(null);
  const [etapa, setEtapa] = useState<'' | 'preparando' | 'enviando'>('');
  const [fila, setFila] = useState<CupomGuardado[]>([]);
  const [enviandoFila, setEnviandoFila] = useState(false);
  const campo = useRef<HTMLInputElement>(null);

  const atualizarFila = useCallback(() => {
    void lerFilaCupons(usuarioId).then(setFila);
  }, [usuarioId]);

  const enviarGuardados = useCallback(async () => {
    setEnviandoFila(true);
    const n = await enviarFilaCupons(usuarioId).catch(() => 0);
    setEnviandoFila(false);
    if (n > 0) setMensagem({ tipo: 'ok', texto: n === 1 ? '1 cupom guardado foi enviado.' : `${n} cupons guardados foram enviados.` });
  }, [usuarioId]);

  // Ao abrir a página e quando a internet volta, envia o que ficou guardado.
  useEffect(() => {
    atualizarFila();
    void enviarGuardados();
    const aoVoltar = () => void enviarGuardados();
    window.addEventListener('online', aoVoltar);
    window.addEventListener(EVENTO_FILA_CUPONS, atualizarFila);
    return () => {
      window.removeEventListener('online', aoVoltar);
      window.removeEventListener(EVENTO_FILA_CUPONS, atualizarFila);
    };
  }, [atualizarFila, enviarGuardados]);

  async function aoEscolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;
    setMensagem(null);
    setEtapa('preparando');
    try {
      const hashOriginal = await hashDoArquivo(arquivo);
      const blob = await reduzir(arquivo);
      if (!blob) {
        setMensagem({ tipo: 'erro', texto: MSG_NAO_ABRE });
        return;
      }
      const chaveOffline = crypto.randomUUID();
      // Qualquer falha no envio guarda a foto no aparelho, com o motivo: nada se perde.
      const guardar = async (erro?: string) => {
        await guardarCupom({ chaveOffline, usuarioId, hashOriginal, blob, ...(erro ? { erro } : {}) });
        setMensagem(erro ? { tipo: 'erro', texto: `${erro} A foto ficou guardada no aparelho.` } : { tipo: 'guardado', texto: MSG_GUARDADO });
      };
      if (!navigator.onLine) {
        await guardar();
        return;
      }
      setEtapa('enviando');
      try {
        const r = await enviarFoto({ blob, hashOriginal, chaveOffline });
        if (r.erro) await guardar(r.erro);
        else setMensagem({ tipo: 'ok', texto: r.ok ?? 'Cupom enviado. O financeiro confirma.' });
      } catch (erro) {
        await guardar(ehFalhaDeRede(erro) ? undefined : 'Não foi possível enviar.');
      }
    } catch {
      setMensagem({ tipo: 'erro', texto: 'Não foi possível preparar a foto. Tente de novo.' });
    } finally {
      setEtapa('');
      if (campo.current) campo.current.value = '';
    }
  }

  const ocupado = etapa !== '';
  return (
    <div className="grid gap-6">
      <section className="painel grid gap-4" aria-labelledby="tirar-foto">
        <h2 id="tirar-foto" className="text-lg font-bold">
          Foto do cupom
        </h2>
        <label className={`botao-principal min-h-14 w-full cursor-pointer text-lg ${ocupado ? 'pointer-events-none opacity-60' : ''}`}>
          {etapa === 'preparando' ? 'Preparando a foto…' : etapa === 'enviando' ? 'Enviando…' : 'Tirar foto do cupom'}
          <input
            ref={campo}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={ocupado}
            onChange={aoEscolher}
            aria-describedby="ajuda-foto"
          />
        </label>
        <p id="ajuda-foto" className="ajuda">
          Enquadre o cupom inteiro, com o valor total legível. Sem internet, a foto fica guardada e é enviada depois.
        </p>
        <p aria-live="polite" className="min-h-5 text-sm">
          {mensagem && (
            <span className={`font-semibold ${mensagem.tipo === 'erro' ? 'text-vermelho' : mensagem.tipo === 'guardado' ? 'text-amarelo' : 'text-pasto'}`}>
              {mensagem.texto}
            </span>
          )}
        </p>
      </section>

      {fila.length > 0 && (
        <section className="painel border-amarelo/60" aria-labelledby="guardados">
          <h2 id="guardados" className="text-lg font-bold">
            Guardados neste aparelho ({fila.length})
          </h2>
          <p className="ajuda mt-1">Fotos tiradas sem internet. São enviadas sozinhas quando a conexão voltar.</p>
          <ul className="mt-3 divide-y divide-borda">
            {fila.map((c) => (
              <li key={c.chaveOffline} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span>
                  <span className="font-semibold">Cupom de {new Date(c.guardadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
                  {c.erro && <span className="block text-sm font-semibold text-vermelho">Não aceito: {c.erro}</span>}
                </span>
                <button
                  type="button"
                  className="text-sm text-vermelho underline"
                  onClick={() => {
                    if (confirm('Descartar esta foto guardada? Ela não foi enviada.')) void descartarCupomGuardado(c.chaveOffline);
                  }}
                >
                  Descartar
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => void enviarGuardados()} disabled={enviandoFila} className="botao-secundario mt-3">
            {enviandoFila ? 'Enviando…' : 'Enviar agora'}
          </button>
        </section>
      )}
    </div>
  );
}
