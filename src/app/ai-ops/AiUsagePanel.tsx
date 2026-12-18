'use client';

import { useState } from 'react';
import { KeyValueLine, ListCard, PlainRow } from '@/components/ScreenKit';
import { Sheet } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import type { UsageLine, UsageReport } from '@/lib/ai/usage';
import { OpenRow } from './OpenRow';

const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '-');
const count = (value: number) => (value ? value.toLocaleString('en-AU') : '0');
/** "at most 3s": the latency bucket a call fell in, not an exact time. */
const bucket = (label: string | null) => (label ? (label.endsWith('+') ? `over ${label.slice(0, -1)}` : `at most ${label}`) : '-');
const lineKey = (line: UsageLine) => `${line.component}|${line.provider}|${line.model}`;

/** The 13 figures of one line, in the table's order. */
function figures(line: UsageLine): Array<[string, string]> {
  return [
    ['Calls', count(line.calls)],
    ['Answered', `${share(line.ok, line.calls)} · ${count(line.ok)}`],
    ['Rate limited (429)', count(line.rateLimited)],
    ['Timed out', count(line.timeouts)],
    ['Moved to the next model', count(line.fellNext)],
    ['Fell back to figures only', count(line.fellFigures)],
    ['Cut by a guard', count(line.guardCut)],
    ['Typical time (p50)', bucket(line.p50)],
    ['Slow time, 1 in 20 (p95)', bucket(line.p95)],
    ['Tokens in', count(line.tokensIn)],
    ['Tokens out', count(line.tokensOut)],
  ];
}

/** What the empty or unread report says in place of lines: the line, and the one under it. */
function emptyLine(report: UsageReport): [string, string | undefined] | null {
  if (!report.configured) return ['No shared store is configured, so call counts are not kept.', 'Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN on the host to keep them.'];
  if (report.lines.length === 0) return [report.partial ? 'The counts could not be read just now.' : 'No AI calls are recorded in these days.', undefined];
  return null;
}

/** One line for the row that opens this view: how many days and lines, or why there are none. */
export function usageSummary(report: UsageReport): string {
  if (!report.configured) return 'Not kept: no shared store';
  if (report.lines.length === 0) return report.partial ? 'Could not be read' : `${report.days} days · no calls`;
  return `${report.days} days · ${report.lines.length} ${report.lines.length === 1 ? 'line' : 'lines'}`;
}

/**
 * Every AI call, app and workers together, from the daily rollup in the shared store
 * (src/lib/ai/usage.ts). Numbers only: no prompt, no answer, no reader. On a phone one row per line,
 * each opening a sheet with its figures; from 1024px the whole table.
 */
export function AiUsagePanel({ report }: { report: UsageReport }) {
  const [open, setOpen] = useState<string | null>(null);
  const empty = emptyLine(report);
  if (empty) {
    return (
      <ListCard label="Every AI call by feature and model">
        <PlainRow name={empty[0]} second={empty[1]} />
      </ListCard>
    );
  }
  const calls = report.lines.reduce((sum, line) => sum + line.calls, 0);
  const opened = report.lines.find((line) => lineKey(line) === open) ?? null;
  return (
    <div className="space-y-3">
      <div className="lg:hidden">
        <ListCard label="Every AI call by feature and model">
          {report.lines.map((line) => (
            <OpenRow
              key={lineKey(line)}
              name={line.component}
              second={`${line.provider}:${line.model}`}
              value={`${count(line.calls)} · ${share(line.ok, line.calls)}`}
              onOpen={() => setOpen(lineKey(line))}
              dialog
            />
          ))}
        </ListCard>
        <p className="mt-2 text-xs text-ink-3">
          <Sentences plain headline="Each line shows its calls and the share answered." lines={['Tap a line for its figures.']} />
        </p>
      </div>
      <div className="hidden overflow-x-auto rounded-panel lg:block">
        <table className="terminal-panel w-full min-w-[720px] rounded-panel text-xs">
          <caption className="sr-only">Every AI call by feature and model</caption>
          <thead>
            <tr className="text-ink-3">
              {['Feature', 'Model', 'Calls', 'Answered', '429s', 'Timeouts', 'Next model', 'Figures only', 'Guard cut', 'Typical', 'Slow', 'Tokens in', 'Tokens out'].map((heading, index) => (
                <th key={heading} scope="col" className={`px-2 py-2 font-medium ${index < 2 ? 'text-left' : 'text-right'}`}>{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody className="font-mono tabular-nums text-ink">
            {report.lines.map((line) => (
              <tr key={lineKey(line)} className="border-t border-line">
                <td className="px-2 py-2 text-left font-sans">{line.component}</td>
                <td className="px-2 text-left">{line.provider}:{line.model}</td>
                <td className="px-2 text-right">{count(line.calls)}</td>
                <td className={`px-2 text-right ${line.calls && line.ok / line.calls < 0.9 ? 'text-negative-soft' : 'text-positive'}`}>{share(line.ok, line.calls)}</td>
                <td className={`px-2 text-right ${line.rateLimited ? 'text-accent' : ''}`}>{count(line.rateLimited)}</td>
                <td className={`px-2 text-right ${line.timeouts ? 'text-accent' : ''}`}>{count(line.timeouts)}</td>
                <td className="px-2 text-right">{count(line.fellNext)}</td>
                <td className={`px-2 text-right ${line.fellFigures ? 'text-negative-soft' : ''}`}>{count(line.fellFigures)}</td>
                <td className={`px-2 text-right ${line.guardCut ? 'text-pending' : ''}`}>{count(line.guardCut)}</td>
                <td className="px-2 text-right">{bucket(line.p50)}</td>
                <td className="px-2 text-right">{bucket(line.p95)}</td>
                <td className="px-2 text-right">{count(line.tokensIn)}</td>
                <td className="px-2 text-right">{count(line.tokensOut)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs leading-snug text-ink-3">
        <Sentences
          plain
          headline={`${count(calls)} calls in all.`}
          lines={[
            'Answered is the share of calls where the model returned text.',
            'Next model: a later free model answered after the first choice could not.',
            "Figures only: no model's answer could be shown, so the reader got the figures or an honest note.",
            'Guard cut: the check stopped the answer.',
            'Typical and slow are the time bucket the middle and the slowest twentieth of calls fell in.',
            "A reader's own key is counted as own-key.",
          ]}
        />
      </p>
      <Sheet open={opened !== null} title={opened ? opened.component : ''} onClose={() => setOpen(null)}>
        {opened ? (
          <div className="grid gap-[6px] text-sub text-ink">
            <p className="text-xs text-ink-3">{opened.provider}:{opened.model}</p>
            {figures(opened).map(([label, value]) => (
              <KeyValueLine key={label} label={label} value={value} />
            ))}
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
