import { cspReportLine } from './line';

export const dynamic = 'force-dynamic';

/** A report is a few hundred bytes. Anything much longer is not one. */
const MAX_BYTES = 8_192;

/**
 * Where the page's report-only policy sends its reports (`report-uri` in next.config.js).
 *
 * A report-only policy with nowhere to report does nothing, and Safari says so with an error in the console on
 * every page. This is that address. Public by design: a browser posts here with no session. It keeps nothing: one
 * short line in the server log, naming the rule and the host only, never a page address, and always 204.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.text()).slice(0, MAX_BYTES);
    const line = cspReportLine(body);
    if (line) console.warn(JSON.stringify({ at: 'csp.report', ...line }));
  } catch {
    // A report that cannot be read is dropped: the browser is owed nothing but the 204.
  }
  return new Response(null, { status: 204 });
}
