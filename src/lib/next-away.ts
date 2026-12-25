/**
 * What a reader put away on Home: a row of Next for you or a holding past their limit with "Not now", and a name they
 * stopped flagging. It is a cookie, so the server's first page already leaves
 * those rows out and nothing is taken off Home once it is drawn. It holds short marks, never a name or a figure, and
 * each mark is made with the reader's own: a second account on this browser never has a row hidden by the first.
 */
export const NEXT_AWAY_COOKIE = 'lyra_next_away';
/** The oldest go first, and the two kinds are counted apart: no number of "Not now"s pushes out a name the reader stopped flagging. */
const KEPT = 40;
/** Before the mark of something put away for good. No mark has a capital in it. */
const FOR_GOOD = 'S';

/** A short mark for a fact (FNV-1a, in base 36). */
export function markOf(reader: string, key: string): string {
  let hash = 0x811c9dc5;
  for (const char of `${reader}|${key}`) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  return hash.toString(36);
}

const newest = (marks: string[]): string[] => [true, false].flatMap((forGood) => marks.filter((mark) => mark.startsWith(FOR_GOOD) === forGood).slice(-KEPT));
export const marksIn = (cookie: string | undefined): string[] => newest((cookie ?? '').split('.').filter((mark) => /^S?[0-9a-z]{1,7}$/.test(mark)));

/** The rows this reader put away, asked for by the fact's own key. */
export function putAwayBy(reader: string, marks: readonly string[]): { has: (key: string) => boolean } {
  const kept = new Set(marks);
  return { has: (key) => kept.has(markOf(reader, key)) || kept.has(`${FOR_GOOD}${markOf(reader, key)}`) };
}

const stored = () => marksIn(document.cookie.split('; ').find((part) => part.startsWith(`${NEXT_AWAY_COOKIE}=`))?.slice(NEXT_AWAY_COOKIE.length + 1));
const store = (marks: string[]) => {
  document.cookie = `${NEXT_AWAY_COOKIE}=${marks.join('.')}; path=/; samesite=lax; max-age=31536000`;
};

/** Safari keeps a cookie a page wrote for seven days at most, so each visit writes the marks again and starts the seven days over. */
export function keepPutAway(): void {
  const marks = stored();
  if (marks.length > 0) store(marks);
}

/** Adds marks to the ones kept, reading the cookie again so a second tab's are not lost. */
function add(marks: string[]): string[] {
  const all = newest([...stored().filter((kept) => !marks.includes(kept)), ...marks]);
  store(all);
  return all;
}

/** "Not now", for each of these facts. */
export const putAwayNow = (reader: string, ...keys: string[]): string[] => add(keys.map((key) => markOf(reader, key)));

/** "Stop flagging": this one stays away until it is brought back. */
export const putAwayForGood = (reader: string, key: string): string[] => add([`${FOR_GOOD}${markOf(reader, key)}`]);

/** Shows these again, however they were put away. */
export function bringBack(reader: string, ...keys: string[]): string[] {
  const back = new Set(keys.flatMap((key) => [markOf(reader, key), `${FOR_GOOD}${markOf(reader, key)}`]));
  const marks = stored().filter((mark) => !back.has(mark));
  store(marks);
  return marks;
}
