import { type NextRequest, NextResponse } from 'next/server';
import { readJsonCapped } from '@/lib/api/body';

/** The answer to a request over its limit, in the words of the thing it was asking for. */
export const tooLargeAnswer = (error: string) => NextResponse.json({ ok: false, error }, { status: 413 });

/**
 * The exact text that was sent, for a route that checks a signature over it or keeps a limit in
 * characters. Null when it is longer than `maxChars`. The shared reader counts a copy first, so an
 * oversized one stops part way. A character is at most three bytes here, so counting to three times
 * the limit never refuses a text the character limit allows.
 */
export async function readTextCapped(request: NextRequest, maxChars: number): Promise<string | null> {
  const { tooLarge } = await readJsonCapped(request.clone() as NextRequest, maxChars * 3);
  if (tooLarge) return null;
  const raw = await request.text();
  return raw.length > maxChars ? null : raw;
}
