import { describe, expect, it } from 'vitest';
import { crc32 } from 'node:zlib';
import { lerPlanilha } from './planilha';

/** Monta um .xlsx mínimo (zip sem compressão) para testar a leitura sem depender do Excel. */
function xlsx(linhas: (string | number)[][]): Uint8Array {
  const col = (i: number) => String.fromCharCode(65 + i);
  const celulas = linhas
    .map(
      (l, r) =>
        `<row r="${r + 1}">${l
          .map((v, c) =>
            typeof v === 'number'
              ? `<c r="${col(c)}${r + 1}"><v>${v}</v></c>`
              : `<c r="${col(c)}${r + 1}" t="inlineStr"><is><t>${v}</t></is></c>`,
          )
          .join('')}</row>`,
    )
    .join('');
  const arquivos: [string, string][] = [
    [
      '[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    ],
    [
      '_rels/.rels',
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ],
    [
      'xl/workbook.xml',
      '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Clientes" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ],
    [
      'xl/_rels/workbook.xml.rels',
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    ],
    [
      'xl/worksheets/sheet1.xml',
      `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${celulas}</sheetData></worksheet>`,
    ],
  ];
  const partes: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [nome, conteudo] of arquivos) {
    const n = Buffer.from(nome);
    const d = Buffer.from(conteudo);
    const crc = crc32(d);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(d.length, 18);
    local.writeUInt32LE(d.length, 22);
    local.writeUInt16LE(n.length, 26);
    partes.push(local, n, d);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(d.length, 20);
    c.writeUInt32LE(d.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(offset, 42);
    central.push(c, n);
    offset += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(central);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(arquivos.length, 8);
  fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(cd.length, 12);
  fim.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...partes, cd, fim]));
}

describe('ler planilha enviada', () => {
  it('CSV em UTF-8', async () => {
    expect(await lerPlanilha('clientes.csv', new TextEncoder().encode('Nome;Telefone\nCasa Ação;41999990001'))).toEqual([
      ['Nome', 'Telefone'],
      ['Casa Ação', '41999990001'],
    ]);
  });

  it('CSV salvo pelo Excel em Windows-1252 (acentos não quebram)', async () => {
    const bytes = new Uint8Array([...Buffer.from('Nome;Telefone\nCasa A'), 0xe7, 0xe3, ...Buffer.from('o;41999990001')]);
    expect((await lerPlanilha('clientes.CSV', bytes))[1]![0]).toBe('Casa Ação');
  });

  it('XLSX: primeira aba, número de telefone vira texto', async () => {
    expect(
      await lerPlanilha(
        'clientes.xlsx',
        xlsx([
          ['Nome', 'WhatsApp'],
          ['Clube Exemplo', 47997336996],
        ]),
      ),
    ).toEqual([
      ['Nome', 'WhatsApp'],
      ['Clube Exemplo', '47997336996'],
    ]);
  });

  it('outro formato ou arquivo corrompido: mensagem clara', async () => {
    await expect(lerPlanilha('clientes.pdf', new Uint8Array([1]))).rejects.toThrow(/\.xlsx ou \.csv/);
    await expect(lerPlanilha('clientes.xlsx', new Uint8Array([1, 2, 3]))).rejects.toThrow(/não foi possível ler/i);
  });
});
