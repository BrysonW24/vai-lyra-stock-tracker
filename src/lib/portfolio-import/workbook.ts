/**
 * Reads the cells of an .xlsx file on the reader's device: no library, no upload.
 *
 * An .xlsx is a zip of XML parts. Only what a broker export needs is read: each sheet's name and its
 * cells as text, with a date cell written as YYYY-MM-DD. Formulas give their last saved value.
 */

export interface Sheet {
  name: string;
  /** Row 1 of the sheet is index 0. A row the file leaves out is an empty list. */
  lines: string[][];
}

type Bytes = Uint8Array<ArrayBuffer>;
type Entry = { method: number; size: number; offset: number };

/** A message written for the reader. Anything else that goes wrong is a file Lyra cannot open. */
export class WorkbookError extends Error {}

/** A small file can unzip to a huge one, so the unzipped size is capped as well as the file's. */
const MAX_UNZIPPED = 20_000_000;
const MAX_LINES = 20_000;
const MAX_COLUMNS = 200;

const damaged = () => new WorkbookError('The Excel file is damaged or locked with a password.');

function listEntries(bytes: Bytes): Map<string, Entry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw damaged();
  const entries = new Map<string, Entry>();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
    if (view.getUint32(at, true) !== 0x02014b50) throw damaged();
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    entries.set(name, { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), offset: view.getUint32(at + 42, true) });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return entries;
}

async function inflate(data: Bytes, room: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new WorkbookError('This browser cannot open Excel files, so save the sheet as CSV and choose that.');
  }
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  // A broken part fails on the reading side below; these only stop the same failure being reported twice.
  writer.write(data).catch(() => undefined);
  writer.close().catch(() => undefined);
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > room) {
      await reader.cancel().catch(() => undefined);
      throw new WorkbookError('The Excel file is too large, so export a shorter date range.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let filled = 0;
  for (const chunk of chunks) {
    out.set(chunk, filled);
    filled += chunk.length;
  }
  return out;
}

const NAMED = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"]]);
const plain = (text: string) =>
  text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex?: string, dec?: string, name?: string) => {
    if (name) return NAMED.get(name) ?? all;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

/** Every <tag> in the XML with its attributes and what it holds. The parts read here never nest a tag in itself. */
function* tags(xml: string, tag: string): Generator<{ attributes: string; inner: string }> {
  for (const m of xml.matchAll(new RegExp(`<${tag}(?=[\\s/>])((?:[^>"']|"[^"]*"|'[^']*')*?)(?:/>|>([\\s\\S]*?)</${tag}>)`, 'g'))) {
    yield { attributes: m[1], inner: m[2] ?? '' };
  }
}
const attribute = (attributes: string, name: string) => {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attributes);
  return m ? plain(m[1] ?? m[2]) : undefined;
};
const first = (xml: string, tag: string) => tags(xml, tag).next().value as { attributes: string; inner: string } | undefined;

/** The words of a string cell. Reading aids over the text (rPh) are not part of it. */
const words = (xml: string) => [...tags(xml.replace(/<rPh[\s\S]*?<\/rPh>/g, ''), 't')].map((t) => plain(t.inner)).join('');

/** Which cell styles show a number as a date. */
function dateStyles(xml: string): Set<number> {
  const custom = new Set<number>();
  for (const { attributes } of tags(xml, 'numFmt')) {
    const code = (attribute(attributes, 'formatCode') ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    if (/[yd]/i.test(code)) custom.add(Number(attribute(attributes, 'numFmtId')));
  }
  const styles = new Set<number>();
  let index = 0;
  for (const { attributes } of tags(first(xml, 'cellXfs')?.inner ?? '', 'xf')) {
    const format = Number(attribute(attributes, 'numFmtId') ?? 0);
    if ((format >= 14 && format <= 17) || format === 22 || custom.has(format)) styles.add(index);
    index += 1;
  }
  return styles;
}

/** Excel counts days from 30 December 1899, or from 1904 in files that say so. */
function dayText(serial: number, from1904: boolean): string {
  const date = new Date(Date.UTC(from1904 ? 1904 : 1899, from1904 ? 0 : 11, from1904 ? 1 : 30) + Math.floor(serial) * 86_400_000);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

/** "AB12" is column 27, counting from 0. */
const columnOf = (ref: string) => [...ref.replace(/[^A-Z]/g, '')].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;

export async function readWorkbook(buffer: ArrayBuffer): Promise<Sheet[]> {
  const bytes: Bytes = new Uint8Array(buffer);
  try {
    const entries = listEntries(bytes);
    const view = new DataView(buffer);
    let room = MAX_UNZIPPED;
    const part = async (name: string): Promise<string> => {
      const entry = entries.get(name.replace(/^\//, ''));
      if (!entry) return '';
      const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
      const data = bytes.subarray(start, start + entry.size);
      if (entry.method !== 0 && entry.method !== 8) throw damaged();
      const out = entry.method === 0 ? data : await inflate(data, room);
      room -= out.length;
      // Some writers put a prefix on every tag (<x:row>); the names are the same without it.
      return new TextDecoder().decode(out).replace(/<(\/?)[A-Za-z][\w.-]*:/g, '<$1');
    };

    const workbook = await part('xl/workbook.xml');
    if (!workbook) throw damaged();
    const links = new Map<string, string>();
    for (const { attributes } of tags(await part('xl/_rels/workbook.xml.rels'), 'Relationship')) {
      const target = attribute(attributes, 'Target') ?? '';
      links.set(attribute(attributes, 'Id') ?? '', target.startsWith('/') ? target : `xl/${target}`);
    }
    const from1904 = /^(1|true)$/.test(attribute(first(workbook, 'workbookPr')?.attributes ?? '', 'date1904') ?? '');
    const dates = dateStyles(await part('xl/styles.xml'));
    const shared = [...tags(await part('xl/sharedStrings.xml'), 'si')].map((si) => words(si.inner));

    const cellText = (attributes: string, inner: string): string => {
      const type = attribute(attributes, 't') ?? 'n';
      if (type === 'inlineStr') return words(inner);
      const value = plain(first(inner, 'v')?.inner ?? '');
      if (type === 's') return shared[Number(value)] ?? '';
      if (type === 'n' && value !== '' && dates.has(Number(attribute(attributes, 's') ?? -1))) return dayText(Number(value), from1904);
      return value;
    };

    const sheets: Sheet[] = [];
    for (const { attributes } of tags(workbook, 'sheet')) {
      const xml = await part(links.get(attribute(attributes, 'r:id') ?? '') ?? '');
      const lines: string[][] = [];
      for (const row of tags(xml, 'row')) {
        const number = Number(attribute(row.attributes, 'r') ?? lines.length + 1);
        if (!(number > 0 && number <= MAX_LINES)) throw new WorkbookError('The Excel file is too long, so export a shorter date range.');
        while (lines.length < number) lines.push([]);
        const cells = lines[number - 1];
        for (const cell of tags(row.inner, 'c')) {
          const ref = attribute(cell.attributes, 'r');
          const column = ref ? columnOf(ref) : cells.length;
          if (column < 0 || column >= MAX_COLUMNS) continue;
          while (cells.length <= column) cells.push('');
          cells[column] = cellText(cell.attributes, cell.inner).trim();
        }
      }
      sheets.push({ name: attribute(attributes, 'name') ?? '', lines });
    }
    return sheets;
  } catch (error) {
    // A zip that ends early or a part that will not unzip throws its own error; the reader needs one line.
    throw error instanceof WorkbookError ? error : damaged();
  }
}
