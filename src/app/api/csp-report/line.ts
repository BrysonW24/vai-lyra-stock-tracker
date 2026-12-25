/** What is kept from one policy report: the rule that was broken and the host it was broken for. */
export interface CspReportLine {
  rule: string;
  host: string;
}

const short = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '');

/** The host of an address, or the bare word a browser sends in its place (`inline`, `eval`, `data`). */
function hostOf(blocked: string): string {
  if (!blocked) return '';
  try {
    return new URL(blocked).host.slice(0, 120);
  } catch {
    // Not an address: a keyword, kept only if it is one plain word.
    return /^[a-z-]{1,24}$/.test(blocked) ? blocked : '';
  }
}

/**
 * One report, in either shape a browser sends (`report-uri`'s `csp-report` object, or the Reporting API's list),
 * cut down to the rule and the host. The page's own address, the referrer and the script sample are never kept:
 * an address can carry what the reader was looking at.
 */
export function cspReportLine(body: string): CspReportLine | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!first || typeof first !== 'object') return null;
  const report = (first as Record<string, unknown>)['csp-report'] ?? (first as Record<string, unknown>).body;
  if (!report || typeof report !== 'object') return null;
  const fields = report as Record<string, unknown>;
  const rule = short(fields['effective-directive'] ?? fields.effectiveDirective ?? fields['violated-directive'], 60).split(' ')[0] ?? '';
  if (!/^[a-z-]+$/.test(rule)) return null;
  return { rule, host: hostOf(short(fields['blocked-uri'] ?? fields.blockedURL, 300)) };
}
