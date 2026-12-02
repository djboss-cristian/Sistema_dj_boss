import { inflateRawSync, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { FichaCompleta } from './ficha';
import { paraGrupo } from './ficha';
import { gerarDocx, gerarPdfGrupo } from './documentos';
import { CAMPOS, SECOES } from './regras';

/** Ficha fictícia montada à mão (sem banco), com cachê para provar que ele não vaza. */
function fichaExemplo(cacheCentavos: number | null): FichaCompleta {
  return {
    id: 'f1',
    eventoId: 'e1',
    status: 'em_edicao',
    prontaEm: null,
    alteradoEm: new Date('2027-03-01T15:00:00Z'),
    alteradoPorNome: 'Prod Exemplo',
    nomeExibicao: 'DJ Boss',
    show: { nome: 'Rodeio Exemplo', data: '2027-03-06', inicio: '22:00', fim: '23:30', cidade: 'Cidade Exemplo', uf: 'SP', local: 'Arena Exemplo', status: 'verde' },
    cacheCentavos,
    podeEditar: true,
    pendentes: 2,
    equipe: [{ nome: 'Roadie Exemplo', funcao: 'Roadie' }],
    documento: null,
    secoes: SECOES.map((s) => ({
      tipo: s.tipo,
      titulo: s.titulo,
      responsavelId: null,
      responsavelNome: s.tipo === 'transporte' ? 'Prod Exemplo' : null,
      observacoes: s.tipo === 'observacoes' ? 'Chegar com 1 hora de antecedência.' : null,
      campos: CAMPOS[s.tipo].map((c) => ({
        ...c,
        valor:
          c.chave === 'endereco' && s.tipo === 'apresentacao'
            ? 'Rua Exemplo, 100 - Centro, Cidade Exemplo/SP'
            : c.chave === 'hotel'
              ? 'Hotel Exemplo'
              : c.chave === 'placa'
                ? null
                : null,
        status: c.chave === 'placa' ? 'nao_se_aplica' : c.chave === 'hotel' || c.chave === 'endereco' ? 'confirmado' : 'pendente',
      })),
      contatos:
        s.tipo === 'contatos'
          ? [{ id: 'c1', funcao: 'Promoter', nome: 'Promoter Exemplo', telefone: '5521998765432', status: 'confirmado' }]
          : [],
      checklist: s.tipo === 'hospedagem' ? [{ id: 'i1', texto: 'Confirmar reserva', feito: true, feitoPorNome: 'Prod Exemplo', feitoEm: new Date() }] : [],
      anexos: s.tipo === 'tecnica' ? [{ id: 'a1', nomeArquivo: 'rider-exemplo.pdf', tipoMime: 'application/pdf', tamanhoBytes: 1000 }] : [],
    })),
  };
}

/** Texto de um PDF do pdf-lib: abre os fluxos compactados e decodifica as strings em hexadecimal. */
function textoDoPdf(bytes: Uint8Array): string {
  const bruto = Buffer.from(bytes).toString('latin1');
  const partes: string[] = [];
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  for (let m = re.exec(bruto); m; m = re.exec(bruto)) {
    // Pixels do logo são binários, não texto: o dicionário logo antes do fluxo diz se é imagem.
    const dicionario = bruto.slice(bruto.lastIndexOf('obj', m.index), m.index);
    if (/\/Subtype \/Image/.test(dicionario)) continue;
    const dados = Buffer.from(m[1]!, 'latin1');
    try {
      partes.push(inflateSync(dados).toString('latin1'));
    } catch {
      partes.push(m[1]!);
    }
  }
  const tudo = partes.join('\n');
  const hex = [...tudo.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((h) => Buffer.from(h[1]!, 'hex').toString('latin1'));
  return `${hex.join('\n')}\n${tudo}`;
}

/** Arquivo de dentro de um .docx (zip), pelo diretório central. */
function arquivoDoDocx(zip: Uint8Array, nome: string): string {
  const b = Buffer.from(zip);
  const fim = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = b.readUInt32LE(fim + 16);
  const total = b.readUInt16LE(fim + 10);
  for (let i = 0; i < total; i++) {
    const metodo = b.readUInt16LE(p + 10);
    const tamanho = b.readUInt32LE(p + 20);
    const n = b.readUInt16LE(p + 28);
    const extra = b.readUInt16LE(p + 30);
    const comentario = b.readUInt16LE(p + 32);
    const local = b.readUInt32LE(p + 42);
    const nomeArquivo = b.toString('utf8', p + 46, p + 46 + n);
    if (nomeArquivo === nome) {
      const inicio = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
      const dados = b.subarray(inicio, inicio + tamanho);
      return (metodo === 8 ? inflateRawSync(dados) : dados).toString('utf8');
    }
    p += 46 + n + extra + comentario;
  }
  throw new Error(`${nome} não encontrado no .docx`);
}

describe('PDF da versão do grupo', () => {
  it('é um PDF com o show, os contatos e os botões de WhatsApp e Waze', async () => {
    const pdf = await gerarPdfGrupo(paraGrupo(fichaExemplo(1000000)));
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
    const t = textoDoPdf(pdf);
    expect(t).toContain('DJ Boss');
    expect(t).toContain('Rodeio Exemplo');
    expect(t).toContain('06/03/2027');
    expect(t).toContain('Promoter Exemplo');
    expect(t).toContain('(21) 99876-5432');
    expect(t).toContain('https://wa.me/5521998765432');
    expect(t).toContain('https://waze.com/ul?q=');
    expect(t).toContain('Hotel Exemplo');
    expect(t).toContain('a confirmar');
    expect(t).toContain('Chegar com 1 hora de anteced');
  });

  it('tem o logo do DJ Boss no cabeçalho (imagem PNG)', async () => {
    const bruto = Buffer.from(await gerarPdfGrupo(paraGrupo(fichaExemplo(null)))).toString('latin1');
    expect(bruto).toMatch(/\/Subtype \/Image/);
    expect(bruto).toMatch(/\/Width 1200/);
  });

  it('nunca contém cachê nem valores, mesmo gerado por quem vê o cachê', async () => {
    const t = textoDoPdf(await gerarPdfGrupo(paraGrupo(fichaExemplo(1234567))));
    expect(t).not.toMatch(/cach|comiss|repasse|R\$|12\.345|1234567/i);
    // Placa "não se aplica" não aparece; checklist interno também não.
    expect(t).not.toContain('Placa');
    expect(t).not.toContain('Confirmar reserva');
  });
});

describe('.docx da ficha', () => {
  it('é editável e traz checklist e anexos', async () => {
    const xml = arquivoDoDocx(await gerarDocx(fichaExemplo(null)), 'word/document.xml');
    expect(xml).toContain('Rodeio Exemplo');
    expect(xml).toContain('Confirmar reserva');
    expect(xml).toContain('rider-exemplo.pdf');
    expect(xml).not.toMatch(/Cachê/);
  });

  it('tem o logo do DJ Boss no cabeçalho', async () => {
    const docx = await gerarDocx(fichaExemplo(null));
    expect(arquivoDoDocx(docx, 'word/document.xml')).toContain('a:blip');
    expect(Buffer.from(docx).toString('latin1')).toMatch(/word\/media\/[^"\s]+\.png/);
  });

  it('inclui o cachê só quando a ficha veio com ele (quem tem Financeiro)', async () => {
    const xml = arquivoDoDocx(await gerarDocx(fichaExemplo(1000000)), 'word/document.xml');
    expect(xml).toContain('Cachê');
    expect(xml).toContain('R$ 10.000,00');
  });
});
