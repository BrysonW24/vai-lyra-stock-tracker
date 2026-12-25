import type { NextRequest } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { readTextWithin } from '@/lib/api/size-limit';
import { rateLimit } from '@/lib/ratelimit';
import { cspReportLine } from './line';

export const dynamic = 'force-dynamic';

/** A report is a few hundred bytes. Reading stops here; a longer body is not a report and is dropped. */
const MAX_BYTES = 8_192;
/** For one address on this server: 20 reports a minute are read, the rest are dropped unread. Kept in memory. */
const LIMIT = { scope: 'csp-report', capacity: 20, windowMs: 60_000 } as const;

/**
 * The address the page policy names for its reports (`report-uri` in next.config.js).
 *
 * Public by design: a browser posts here with no session, and the middleware leaves this path alone. It keeps
 * nothing: one short line in the server log, naming the rule and the host only, never a page address, and
 * always 204.
 */
export async function POST(request: NextRequest) {
  try {
    if (rateLimit(clientIp(request), LIMIT).allowed) {
      const body = await readTextWithin(request, MAX_BYTES);
      const line = body === null ? null : cspReportLine(body);
      if (line) console.warn(JSON.stringify({ at: 'csp.report', ...line }));
    }
  } catch {
    // A report that cannot be read is dropped: the browser is owed nothing but the 204.
  }
  return new Response(null, { status: 204 });
}
