/**
 * The pieces of a moment, in words, the same on the server and in every browser.
 *
 * A date printed whole by `Intl.DateTimeFormat` is in the engine's own style, and engines differ. For
 * en-AU the server and Chrome write "25 Dec, 12:30 am" and "1 July"; Safari writes "25 Dec at 12:30 am"
 * and "1 Jul". Text that differs between the server and the browser is React error 418: the page is
 * thrown away and drawn again. So only numbers and the short weekday are taken from the engine. The
 * month's name and the words between the pieces are ours, spelled as the server always has.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', 'July', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];

export interface DateWords {
  /** "Fri" */
  weekday: string;
  /** "1", never "01" */
  day: string;
  /** "Sept" */
  month: string;
  /** "2026" */
  year: string;
  /** "12:30 am" */
  clock: string;
  /** "00:30" */
  clock24: string;
}

/** Building a formatter is slow and some lists have thousands of rows, so each zone's is kept. */
const readers = new Map<string, Intl.DateTimeFormat>();

function reader(timeZone: string | undefined): Intl.DateTimeFormat {
  // No zone means the machine's own, which can change while a page is open, so that one is not kept.
  const kept = timeZone === undefined ? undefined : readers.get(timeZone);
  if (kept) return kept;
  const made = new Intl.DateTimeFormat('en-AU', {
    timeZone, weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  if (timeZone !== undefined) readers.set(timeZone, made);
  return made;
}

/**
 * The pieces in a zone, or in the machine's own zone when none is given. Null for a moment that cannot be
 * read. A zone the engine does not know throws, as `Intl.DateTimeFormat` does.
 */
export function dateWords(at: Date, timeZone?: string): DateWords | null {
  if (Number.isNaN(at.getTime())) return null;
  const parts = reader(timeZone).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((piece) => piece.type === type)?.value ?? '';
  const hour = Number(part('hour'));
  const minute = part('minute').padStart(2, '0');
  return {
    weekday: part('weekday'),
    day: String(Number(part('day'))),
    month: MONTHS[Number(part('month')) - 1],
    year: part('year'),
    clock: `${hour % 12 || 12}:${minute} ${hour < 12 ? 'am' : 'pm'}`,
    clock24: `${String(hour).padStart(2, '0')}:${minute}`,
  };
}
