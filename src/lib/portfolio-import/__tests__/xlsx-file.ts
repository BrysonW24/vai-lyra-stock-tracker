import { deflateRawSync } from 'node:zlib';

/** A date cell: the day count Excel stores, shown through a date style. */
export const day = (serial: number) => ({ serial });
type Cell = string | number | { serial: number };

interface Options {
  /** Strings written in the cell itself, not in the shared list. */
  inline?: boolean;
  /** A prefix on every sheet tag, as some writers add. */
  prefix?: string;
  /** Parts left uncompressed. */
  stored?: boolean;
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const letter = (column: number) => String.fromCharCode(65 + column);

function zip(parts: Record<string, string>, stored: boolean): ArrayBuffer {
  const files: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(parts)) {
    const raw = Buffer.from(text);
    const data = stored ? raw : deflateRawSync(raw);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(stored ? 0 : 8, 4);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(raw.length, 18);
    common.writeUInt16LE(name.length, 22);
    files.push(Buffer.from('PK\x03\x04', 'latin1'), common, Buffer.from(name), data);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    directory.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, Buffer.from(name));
    offset += 30 + name.length + data.length;
  }
  const list = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0, 'latin1');
  end.writeUInt16LE(Object.keys(parts).length, 8);
  end.writeUInt16LE(Object.keys(parts).length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...files, list, end])).buffer;
}

/** A small, real .xlsx: a zip of the parts Excel writes. Style 1 is a date. */
export function xlsxFile(sheets: Record<string, Cell[][]>, { inline = false, prefix = '', stored = false }: Options = {}): ArrayBuffer {
  const p = prefix && `${prefix}:`;
  const shared: string[] = [];
  const cell = (value: Cell, ref: string) => {
    if (typeof value === 'number') return `<${p}c r="${ref}"><${p}v>${value}</${p}v></${p}c>`;
    if (typeof value === 'object') return `<${p}c r="${ref}" s="1"><${p}v>${value.serial}</${p}v></${p}c>`;
    if (inline) return `<${p}c r="${ref}" t="inlineStr"><${p}is><${p}t>${escape(value)}</${p}t></${p}is></${p}c>`;
    return `<${p}c r="${ref}" t="s"><${p}v>${shared.push(value) - 1}</${p}v></${p}c>`;
  };
  const names = Object.keys(sheets);
  const parts: Record<string, string> = {
    'xl/workbook.xml': `<?xml version="1.0"?><workbook xmlns:r="r"><sheets>${names
      .map((name, i) => `<sheet name="${escape(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${names
      .map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('')}</Relationships>`,
    'xl/styles.xml': '<styleSheet><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
  };
  names.forEach((name, i) => {
    const rows = sheets[name].map((cells, r) =>
      cells.length ? `<${p}row r="${r + 1}">${cells.map((value, c) => (value === '' ? '' : cell(value, `${letter(c)}${r + 1}`))).join('')}</${p}row>` : '');
    parts[`xl/worksheets/sheet${i + 1}.xml`] = `<${p}worksheet><${p}cols/><${p}sheetData>${rows.join('')}</${p}sheetData></${p}worksheet>`;
  });
  parts['xl/sharedStrings.xml'] = `<sst>${shared.map((text) => `<si><t xml:space="preserve">${escape(text)}</t></si>`).join('')}</sst>`;
  return zip(parts, stored);
}
