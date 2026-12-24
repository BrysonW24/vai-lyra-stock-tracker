import { type NextRequest, NextResponse } from 'next/server';
import { readJsonCapped } from '@/lib/api/body';

/** The answer to a request over its limit, in the words of the thing it was asking for. */
export const tooLargeAnswer = (error: string) => NextResponse.json({ ok: false, error }, { status: 413 });

/**
 * The exact text that was sent, for a route that checks a signature over it. Null when it is over
 * `maxBytes`. The shared reader counts a copy first, so an oversized one stops part way.
 */
export async function readTextWithin(request: NextRequest, maxBytes: number): Promise<string | null> {
  const { tooLarge } = await readJsonCapped(request.clone() as NextRequest, maxBytes);
  return tooLarge ? null : request.text();
}

/**
 * The same, for a limit kept in characters. A character is at most three bytes here, so counting to
 * three times the limit never refuses a text the character limit allows.
 */
export async function readTextCapped(request: NextRequest, maxChars: number): Promise<string | null> {
  const raw = await readTextWithin(request, maxChars * 3);
  return raw === null || raw.length > maxChars ? null : raw;
}
