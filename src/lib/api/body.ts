import { type NextRequest, NextResponse } from 'next/server';

/** One settings save: preferences, alert settings, one watchlist name. Muting a hundred names and a hundred themes is about 11 KB. */
export const SETTINGS_SAVE_BYTES = 64 * 1024;
/** A whole book: the 500 rows a broker file may hold, each with the longest note, in any alphabet. */
export const BOOK_SAVE_BYTES = 1024 * 1024;

/**
 * Reads the exact text of a body and stops at the limit. The bytes are counted as they arrive, because
 * a chunked request carries no Content-Length and a header can be wrong. A header that already says too
 * much is refused before anything is read.
 */
export async function readBodyText(
  request: NextRequest,
  maxBytes: number,
): Promise<{ text?: string; tooLarge?: boolean; invalid?: boolean }> {
  if (Number(request.headers.get('content-length') || 0) > maxBytes) return { tooLarge: true };
  const decoder = new TextDecoder();
  let raw = '';
  try {
    const reader = request.body?.getReader();
    for (let size = 0; reader; ) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => {});
        return { tooLarge: true };
      }
      raw += decoder.decode(value, { stream: true });
    }
    return { text: raw + decoder.decode() };
  } catch {
    return { invalid: true };
  }
}

/** The same for a JSON body. */
export async function readJsonCapped<T>(
  request: NextRequest,
  maxBytes: number,
): Promise<{ body?: T; tooLarge?: boolean; invalid?: boolean }> {
  const { text, ...refused } = await readBodyText(request, maxBytes);
  if (text === undefined) return refused;
  try {
    return { body: JSON.parse(text) as T };
  } catch {
    return { invalid: true };
  }
}

/** What a signed-in save sent, or the answer to give when it is too big or cannot be read. */
export async function readSave<T extends object>(
  request: NextRequest,
  maxBytes: number,
): Promise<{ body: T; refusal?: undefined } | { body?: undefined; refusal: NextResponse }> {
  const { body, tooLarge } = await readJsonCapped<T>(request, maxBytes);
  if (tooLarge) return { refusal: NextResponse.json({ ok: false, error: 'That is too much to save at once, so nothing was saved.' }, { status: 413 }) };
  if (!body || typeof body !== 'object') return { refusal: NextResponse.json({ ok: false, error: 'That could not be read, so nothing was saved.' }, { status: 400 }) };
  return { body };
}
