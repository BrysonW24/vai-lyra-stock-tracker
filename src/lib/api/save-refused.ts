/**
 * The words for a save the database refused. Its own words ("duplicate key value violates unique constraint") are
 * never shown: the reader gets `sentence`, and the log gets the code. A sentence raised by one of Lyra's own database
 * functions (P0001, "Not enough available cash") was written for the reader, so it is passed on.
 */
export function saveRefused(error: { code?: string | null; message?: string | null }, where: string, sentence: string): string {
  if (error.code === 'P0001' && error.message) return error.message;
  console.error(JSON.stringify({ at: where, event: 'save_refused', code: error.code || null }));
  return sentence;
}
