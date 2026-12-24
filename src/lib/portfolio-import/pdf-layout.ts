/**
 * Turns the words on a PDF's pages back into rows and columns. A PDF holds only where each word sits,
 * so a table is rebuilt from the positions of its own column names, and anything unclear is refused.
 */
import { namesShares, type Source } from './parse';

/** Some words, with the left edge, baseline and width they were drawn at. `y` runs up the page. */
export interface Word {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Cell {
  text: string;
  from: number;
  to: number;
}
interface Row {
  y: number;
  height: number;
  cells: Cell[];
}

/** Shown to the reader as it is. */
export class PdfError extends Error {}

const INSTEAD = 'so export CSV or Excel instead.';
const NUMBER = /^[-($A-Z ]{0,5}\d[\d,]*(\.\d+)?\)?$/;
const CODE = /^[A-Z][A-Z0-9]{1,5}(\.[A-Z]{1,2})?( - .+)?$/;

/** The rows of one page, top to bottom, with words that touch joined into one cell. */
function rowsOf(words: Word[]): Row[] {
  const rows: { y: number; height: number; words: Word[] }[] = [];
  for (const word of [...words].filter(({ text }) => text.trim()).sort((a, b) => b.y - a.y)) {
    const row = rows.at(-1);
    if (row && row.y - word.y < Math.min(row.height, word.height) * 0.5) row.words.push(word);
    else rows.push({ y: word.y, height: word.height, words: [word] });
  }
  return rows.map(({ y, height, words: found }) => {
    const cells: Cell[] = [];
    for (const { text, x, width, height: size } of found.sort((a, b) => a.x - b.x)) {
      const last = cells.at(-1);
      const gap = last ? x - last.to : 0;
      if (last && gap < size * 0.6) {
        last.text = `${last.text}${gap > size * 0.12 && !/\s$/.test(last.text) ? ' ' : ''}${text}`;
        last.to = Math.max(last.to, x + width);
      } else cells.push({ text, from: x, to: x + width });
    }
    return { y, height, cells: cells.map((cell) => ({ ...cell, text: cell.text.replace(/\s+/g, ' ').trim() })) };
  });
}

const middle = ({ from, to }: Cell) => (from + to) / 2;

/**
 * Columns set close together can come out as one piece ("2026-02-05 VAS", "3.00 AUD"), so a number or a
 * date is taken apart from the words beside it. Each part keeps its share of the width.
 */
function parts({ text, from, to }: Cell): Cell[] {
  const each = (to - from) / text.length;
  const found: (Cell & { figure: boolean })[] = [];
  for (const { 0: word, index } of text.matchAll(/\S+/g)) {
    const figure = /^[-$(]*\d[\d,./:-]*\)?$/.test(word);
    const last = found.at(-1);
    const end = from + (index + word.length) * each;
    if (last && !figure && !last.figure) Object.assign(last, { text: `${last.text} ${word}`, to: end });
    else found.push({ text: word, from: from + index * each, to: end, figure });
  }
  return found;
}

/** Each part of a cell goes under the heading it overlaps most, or else the nearest one. */
function under(headings: Cell[], cells: Cell[]): string[] {
  const line = headings.map(() => '');
  for (const cell of cells.flatMap(parts)) {
    const overlap = ({ from, to }: Cell) => Math.min(to, cell.to) - Math.max(from, cell.from);
    let best = 0;
    headings.forEach((heading, i) => {
      const [now, before] = [overlap(heading), overlap(headings[best])];
      if (now > 0 || before > 0 ? now > before : Math.abs(middle(heading) - middle(cell)) < Math.abs(middle(headings[best]) - middle(cell))) best = i;
    });
    line[best] = line[best] ? `${line[best]} ${cell.text}` : cell.text;
  }
  return line;
}

/** A heading can take up to three lines ("Avg." over "Price"). The widest line sets the columns. */
function headingAt(rows: Row[], at: number): { headings: Cell[]; lines: number } | null {
  for (const lines of [1, 2, 3]) {
    const group = rows.slice(at, at + lines);
    if (group.length < lines || group.some(({ cells }) => cells.some(({ text }) => /\d/.test(text)))) return null;
    if (group.some((row, i) => i > 0 && group[i - 1].y - row.y > row.height * 2)) return null;
    const widest = group.reduce((a, b) => (b.cells.length > a.cells.length ? b : a));
    const joined = widest.cells.map((cell) => ({ ...cell, text: '' }));
    for (const { cells } of group) under(widest.cells, cells).forEach((text, i) => { joined[i].text = `${joined[i].text} ${text}`.trim(); });
    if (namesShares(joined.map(({ text }) => text))) return { headings: joined, lines };
  }
  return null;
}

/** CommSec contract notes: one trade, written as labels with their values beside them. */
const NOTE_COLUMNS = 'Confirmation Number,Trade Date,Buy/ Sell,Security,Units,Average Price ($),Brokerage (inc GST.)'.split(',');

const NOTE_STARTS = /WE HAVE (BOUGHT|SOLD) THE FOLLOWING SECURITIES/;
const NOTE_CODE = /^[A-Z0-9]{3,6}$/;
/** A security is described up to FULLY PAID, so one word after that is the code, unless it still describes the security. */
const NOTE_CODE_AFTER = /^SECURITY\b.*\bFULLY PAID (?!(?:CDI|CDIS|UNIT|UNITS|NEW|DEF|PREF|NOTES|CLASS|RIGHTS|ORD|SHARE|SHARES|TRUST|FUND|ETF|STOCK|SECS|CPS)$)([A-Z0-9]{3,6})$/;

/**
 * The share code on a note has no label. A buy prints it alone on a line under the company. A sale can print
 * it out to the right of the company or the security, so there it is taken only when it stands apart from the
 * words before it, or when it is the one word after FULLY PAID. Nothing below the dates is looked at: a number alone on a line there is not a code.
 */
function noteCode(rows: string[][]): string {
  const from = rows.findIndex(([first]) => /^COMPANY\b/.test(first ?? ''));
  if (from < 0) return '';
  const until = rows.findIndex(([first], i) => i > from && /^(?:AS AT )?DATE\b/.test(first ?? ''));
  const named = rows.slice(from, until < 0 ? undefined : until);
  const alone = named.slice(1).find((cells) => cells.length === 1 && NOTE_CODE.test(cells[0]));
  if (alone) return alone[0];
  for (const cells of named) {
    const last = cells.at(-1) ?? '';
    const before = cells.slice(0, -1).join(' ').replace(/^(?:COMPANY|SECURITY)\s*:?\s*/, '');
    if (before && NOTE_CODE.test(last)) return last;
    const after = NOTE_CODE_AFTER.exec(cells.join(' '))?.[1];
    if (after) return after;
  }
  return '';
}

/** `rows` are the lines of every page, each as the pieces set apart on it. */
function contractNotes(rows: string[][]): Source | null {
  const text = rows.map((cells) => cells.join(' '));
  const starts = text.flatMap((line, i) => (NOTE_STARTS.test(line) ? [i] : []));
  if (!starts.length) return null;
  const lines = starts.map((start, n) => {
    const note = text.slice(start, starts[n + 1]).join('\n');
    const value = (label: RegExp) => new RegExp(`${label.source}\\s*:?\\s*(?:\\(AUD\\))?\\s*:?\\s*\\$?\\s*([\\d,./]+)`).exec(note)?.[1] ?? '';
    const line = [
      value(/CONFIRMATION NO\.?/),
      value(/(?<!AS AT )(?<!SETTLEMENT )DATE/),
      NOTE_STARTS.exec(note)?.[1] === 'BOUGHT' ? 'B' : 'S',
      noteCode(rows.slice(start, starts[n + 1])),
      value(/TOTAL UNITS/),
      value(/AVERAGE PRICE/),
      value(/BROKERAGE[^\n:]*/),
    ];
    if (line.some((cell) => !cell)) throw new PdfError(`Part of this contract note could not be read, ${INSTEAD}`);
    return line;
  });
  return { pdf: true, lines: [NOTE_COLUMNS, ...lines] };
}

/** The share tables on these pages. Throws a PdfError with what to do instead when there is no clear one. */
export function sourcesOnPages(pages: Word[][]): Source[] {
  const read = pages.map(rowsOf);
  const text = read.map((rows) => rows.map(({ cells }) => cells.map((cell) => cell.text).join(' ')).join('\n')).join('\n');
  if (!text.trim()) throw new PdfError(`That PDF is a picture of a page with no words in it to read, ${INSTEAD}`);

  const notes = contractNotes(read.flatMap((rows) => rows.map(({ cells }) => cells.map((cell) => cell.text))));
  if (notes) return [notes];
  // One of its statements lists each share more than once: held, traded and again by result.
  if (/interactive brokers/i.test(text)) throw new PdfError(`An Interactive Brokers PDF lists the same shares several times, ${INSTEAD}`);

  const tables: { headings: Cell[]; lines: string[][] }[] = [];
  let guess: { headings: Cell[]; lines: string[][] } | null = null;
  for (const rows of read) {
    let table: (typeof tables)[number] | null = null;
    for (let i = 0; i < rows.length; i += 1) {
      const found = headingAt(rows, i);
      if (found) {
        const names = found.headings.map((cell) => cell.text);
        table = tables.find(({ lines }) => lines[0].join('|') === names.join('|')) ?? null;
        if (table) table.headings = found.headings;
        else tables.push((table = { headings: found.headings, lines: [names] }));
        i += found.lines - 1;
      } else if (table && rows[i].cells.length > 2) table.lines.push(under(table.headings, rows[i].cells));
    }
  }
  if (tables.length > 1) throw new PdfError(`That PDF has more than one list of shares and Lyra cannot tell which to count, ${INSTEAD}`);
  if (tables.length) return [{ pdf: true, lines: tables[0].lines }];

  // No column name is known. A table of shares is still worth showing, for the reader to name its columns.
  const isShare = ({ cells }: Row) => cells.some(({ text: cell }) => CODE.test(cell)) && cells.filter(({ text: cell }) => NUMBER.test(cell)).length >= 2;
  for (const rows of read) {
    const first = rows.findIndex(isShare);
    if (first < 0) continue;
    const above = rows[first - 1];
    const named = above && above.cells.length >= 3 && !above.cells.some(({ text: cell }) => NUMBER.test(cell));
    guess ??= { headings: (named ? above : rows[first]).cells, lines: named ? [above.cells.map((cell) => cell.text)] : [] };
    const { headings, lines } = guess;
    lines.push(...rows.filter(isShare).map(({ cells }) => under(headings, cells)));
  }
  if (!guess) throw new PdfError(`No share rows were found in that PDF, ${INSTEAD}`);
  return [{ pdf: true, lines: guess.lines }];
}
