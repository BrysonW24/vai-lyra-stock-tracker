/**
 * What a reader put away with "Not now" on Next for you. It is a cookie, so the server's first page already leaves
 * those rows out and nothing is taken off Home once it is drawn. It holds short marks, never a name or a figure, and
 * each mark is made with the reader's own: a second account on this browser never has a row hidden by the first.
 */
export const NEXT_AWAY_COOKIE = 'lyra_next_away';
/** The oldest go first. */
const KEPT = 40;

/** A short mark for a fact (FNV-1a, in base 36). */
export function markOf(reader: string, key: string): string {
  let hash = 0x811c9dc5;
  for (const char of `${reader}|${key}`) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  return hash.toString(36);
}

export const marksIn = (cookie: string | undefined): string[] => (cookie ?? '').split('.').filter((mark) => /^[0-9a-z]{1,7}$/.test(mark)).slice(-KEPT);

/** The rows this reader put away, asked for by the fact's own key. */
export function putAwayBy(reader: string, marks: readonly string[]): { has: (key: string) => boolean } {
  const kept = new Set(marks);
  return { has: (key) => kept.has(markOf(reader, key)) };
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

/** Adds a mark to the ones kept, reading the cookie again so a second tab's are not lost. */
export function putAwayNow(reader: string, key: string): string[] {
  const mark = markOf(reader, key);
  const marks = [...stored().filter((kept) => kept !== mark), mark].slice(-KEPT);
  store(marks);
  return marks;
}
