import { rateLimit } from '@/lib/ratelimit';
import { cspReportLine } from './line';

export const dynamic = 'force-dynamic';

/** A report is a few hundred bytes. Anything much longer is not one. */
const MAX_BYTES = 8_192;
/** One budget for the whole route on this server: 60 reports a minute are read, the rest are dropped unread. */
const LIMIT = { scope: 'csp-report', capacity: 60, windowMs: 60_000 } as const;

/**
 * The address the page policy names for its reports (`report-uri` in next.config.js).
 *
 * Public by design: a browser posts here with no session. It keeps nothing: one short line in the server log,
 * naming the rule and the host only, never a page address, and always 204.
 */
export async function POST(request: Request) {
  try {
    if (rateLimit('all', LIMIT).allowed) {
      const body = (await request.text()).slice(0, MAX_BYTES);
      const line = cspReportLine(body);
      if (line) console.warn(JSON.stringify({ at: 'csp.report', ...line }));
    }
  } catch {
    // A report that cannot be read is dropped: the browser is owed nothing but the 204.
  }
  return new Response(null, { status: 204 });
}
