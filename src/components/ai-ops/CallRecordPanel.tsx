/** The owner's record of the calls the home screen showed them. Rendered only inside the founder-gated AI Ops page. */
import { Sentences } from '@/components/Sentences';
import { summariseCalls, HORIZONS, type CallRow } from '@/lib/calls/summary';
import { formatSignedPercent } from '@/lib/format';
import { dayLabel } from '@/lib/local-day';

const move = (value: number | string | null) => (value === null ? '-' : formatSignedPercent(Number(value)));

export function CallRecordPanel({ rows }: { rows: CallRow[] | null }) {
  return (
    <div className="terminal-panel-soft rounded-panel p-3">
      <h2 className="text-xs font-semibold text-ink">Call record</h2>
      <p className="mt-1 text-xs text-ink-3">
        <Sentences
          plain
          headline="What your home screen called for on your holdings (exits, trims and waits), and how each price moved 5, 20 and 60 trading days later."
          lines={['For you only.', 'A price move is not a verdict on the call.']}
        />
      </p>
      {rows === null ? (
        <p className="mt-2 text-xs text-ink-2">The record could not be read.</p>
      ) : rows.length === 0 ? (
        <p className="mt-2 text-xs text-ink-2">
          <Sentences plain headline="No calls recorded yet." lines={['One is kept when your home screen shows it in the full view.']} />
        </p>
      ) : (
        <>
          <ul className="mt-2 space-y-1 text-xs text-ink-2">
            {summariseCalls(rows).map((group) => (
              <li key={group.call}>
                <span className="font-semibold capitalize text-ink">{group.call}</span> ({group.calls}):{' '}
                {group.horizons.map((h) => `${h.days}d ${h.median === null ? 'not yet' : `${formatSignedPercent(h.median)} median of ${h.n}`}`).join(', ')}
              </li>
            ))}
          </ul>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="text-xs text-ink-3">
                <tr>
                  {['Called', 'Name', 'Call', 'Price', ...HORIZONS.map((days) => `${days}d`)].map((heading) => (
                    <th key={heading} className="py-1 pr-3 font-medium">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="text-ink-2">
                {rows.slice(0, 40).map((row) => (
                  <tr key={row.id} className="border-t border-line">
                    <td className="py-1 pr-3">{row.called_on}</td>
                    <td className="py-1 pr-3 text-ink">{row.symbol}</td>
                    <td className="py-1 pr-3">{row.call}</td>
                    <td className="py-1 pr-3">{Number(row.price).toLocaleString('en-US', { maximumFractionDigits: 2 })} {row.currency ?? ''}{row.price_day ? `, ${dayLabel(row.price_day)}` : ''}</td>
                    <td className="py-1 pr-3">{move(row.return_5d)}</td>
                    <td className="py-1 pr-3">{move(row.return_20d)}</td>
                    <td className="py-1 pr-3">{move(row.return_60d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
