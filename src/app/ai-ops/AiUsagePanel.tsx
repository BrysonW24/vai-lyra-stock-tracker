import type { UsageLine, UsageReport } from '@/lib/ai/usage';

const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '-');
const count = (value: number) => (value ? value.toLocaleString('en-AU') : '0');
/** "at most 3s": the latency bucket a call fell in, not an exact time. */
const bucket = (label: string | null) => (label ? (label.endsWith('+') ? `over ${label.slice(0, -1)}` : `≤${label}`) : '-');

function Row({ line }: { line: UsageLine }) {
  const shown = line.ok;
  return (
    <tr className="border-t border-line">
      <td className="py-1 pr-2 text-left">{line.component}</td>
      <td className="pr-2 text-left">{line.provider}:{line.model}</td>
      <td className="text-right">{count(line.calls)}</td>
      <td className={`text-right ${line.calls && shown / line.calls < 0.9 ? 'text-negative-soft' : 'text-positive'}`}>{share(shown, line.calls)}</td>
      <td className={`text-right ${line.rateLimited ? 'text-accent' : ''}`}>{count(line.rateLimited)}</td>
      <td className={`text-right ${line.timeouts ? 'text-accent' : ''}`}>{count(line.timeouts)}</td>
      <td className="text-right">{count(line.fellNext)}</td>
      <td className={`text-right ${line.fellFigures ? 'text-negative-soft' : ''}`}>{count(line.fellFigures)}</td>
      <td className={`text-right ${line.guardCut ? 'text-pending' : ''}`}>{count(line.guardCut)}</td>
      <td className="text-right">{bucket(line.p50)}</td>
      <td className="text-right">{bucket(line.p95)}</td>
      <td className="text-right">{count(line.tokensIn)}</td>
      <td className="text-right">{count(line.tokensOut)}</td>
    </tr>
  );
}

/**
 * Every AI call, app and workers together, from the daily rollup in the shared store
 * (src/lib/ai/usage.ts). Numbers only: no prompt, no answer, no reader.
 */
export function AiUsagePanel({ report }: { report: UsageReport }) {
  const calls = report.lines.reduce((sum, line) => sum + line.calls, 0);
  return (
    <section className="terminal-panel-soft rounded-panel p-3" aria-labelledby="ai-usage-title">
      <h2 id="ai-usage-title" className="mb-2 text-xs font-semibold text-ink-title">
        Every AI call by feature and model, last {report.days} days (Sydney days)
      </h2>
      {!report.configured ? (
        <p className="text-xs text-ink-3">
          No shared store is configured, so call counts are not kept. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN on the host to keep them.
        </p>
      ) : report.lines.length === 0 ? (
        <p className="text-xs text-ink-3">{report.partial ? 'The counts could not be read just now.' : 'No AI calls are recorded in these days.'}</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-xs">
              <thead>
                <tr className="text-ink-3">
                  <th scope="col" className="text-left font-medium">feature</th>
                  <th scope="col" className="text-left font-medium">model</th>
                  <th scope="col" className="text-right font-medium">calls</th>
                  <th scope="col" className="text-right font-medium">answered</th>
                  <th scope="col" className="text-right font-medium">429s</th>
                  <th scope="col" className="text-right font-medium">timeouts</th>
                  <th scope="col" className="text-right font-medium">next model</th>
                  <th scope="col" className="text-right font-medium">figures only</th>
                  <th scope="col" className="text-right font-medium">guard cut</th>
                  <th scope="col" className="text-right font-medium">p50</th>
                  <th scope="col" className="text-right font-medium">p95</th>
                  <th scope="col" className="text-right font-medium">tokens in</th>
                  <th scope="col" className="text-right font-medium">tokens out</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums text-ink-title">
                {report.lines.map((line) => (
                  <Row key={`${line.component}|${line.provider}|${line.model}`} line={line} />
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs leading-snug text-ink-3">
            {count(calls)} calls. Answered is the share of calls where the model returned text. Next model: a later free model answered after the first choice could not. Figures only: no model&apos;s answer could be shown, so the reader got the figures or an honest note. Guard cut: the check stopped the answer. p50 and p95 are the time bucket the middle and the slowest twentieth of calls fell in. A reader&apos;s own key is counted as own-key.
          </p>
        </>
      )}
    </section>
  );
}
