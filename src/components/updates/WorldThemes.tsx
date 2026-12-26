import type { InstrumentMove, WorldSnapshot } from '@/lib/world/compute';
import { WORLD_THEMES } from '@/lib/world/instruments';
import { formatChange, sessionLabel } from '@/lib/world/text';
import { panelClass } from '@/lib/ui';

/**
 * "By theme" on the world board: robotics, quantum, AI and the rest, each name with its last close
 * and the day that close belongs to. The theme list is read from recorded closes only, so before the
 * recording job has run there is nothing to show, and the section says so. Solo has no database, so
 * closes are never recorded there and it says that instead. No row is invented.
 */
function Name({ move }: { move: InstrumentMove }) {
  const tone = move.change1d === null ? 'text-ink-2' : move.change1d >= 0 ? 'text-positive' : 'text-negative';
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-3 py-1 text-xs">
      <span className="min-w-0 break-words text-ink" title={`${move.label} (${move.market})`}>
        {move.label}
        {move.kind === 'fund' ? <span className="ml-1.5 text-xs text-ink-3">fund</span> : null}
        {move.trading ? <span className="ml-1.5 text-xs uppercase tracking-wide text-ink-3">live</span> : null}
      </span>
      <span className="text-right text-xs text-ink-3">{sessionLabel(move.session)}</span>
      <span className={`w-14 text-right tabular-nums ${tone}`}>{formatChange(move.change1d, move.unit)}</span>
    </li>
  );
}

/** The closes a theme's average runs to, its funds left out as the average leaves them: ", to Wed 23 Dec", or ", closes Tue 22 Dec to Wed 23 Dec" where a group's markets last closed on different days. */
function closesTo(names: InstrumentMove[]): string {
  const days = names.filter((move) => move.kind === 'stock' && move.change5d !== null).map((move) => move.session).sort();
  const [first, last] = [days[0], days.at(-1)];
  if (!first || !last) return '';
  return first === last ? `, to ${sessionLabel(last)}` : `, closes ${sessionLabel(first)} to ${sessionLabel(last)}`;
}

export function WorldThemes({ snapshot }: { snapshot: WorldSnapshot }) {
  const stored = snapshot.moves.some((move) => move.themeOnly);
  const groups = Object.entries(WORLD_THEMES).flatMap(([id, label]) => {
    const names = snapshot.moves
      .filter((move) => move.themes?.includes(id))
      .sort((a, b) => (b.change1d ?? -Infinity) - (a.change1d ?? -Infinity));
    return names.length ? [{ id, label, names, summary: snapshot.themes?.find((theme) => theme.id === id) }] : [];
  });

  return (
    <div className={`${panelClass} p-3`} aria-labelledby="world-themes-title">
      <h3 id="world-themes-title" className="text-xs font-semibold text-ink">
        By theme
      </h3>
      {!stored ? (
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          {process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
            ? 'Nothing is stored for the themes yet. They appear once the World Sessions job has recorded closes: it runs on weekdays after each market shuts.'
            : 'Theme closes need an account site. Solo has no database, so none are recorded here.'}
        </p>
      ) : (
        <>
          <p className="mt-0.5 text-xs text-ink-3">Each name&apos;s last recorded close, with its day. Tap a theme to open it.</p>
          <div className="mt-1 divide-y divide-line">
            {groups.map((group) => (
              <details key={group.id}>
                <summary className="flex min-h-[44px] cursor-pointer flex-wrap items-center justify-between gap-x-3 py-1 text-xs">
                  <span className="min-w-0 text-ink">
                    {group.label} <span className="text-ink-3">({group.names.length})</span>
                  </span>
                  {group.summary ? (
                    <span className="text-xs text-ink-3">
                      5 days: {formatChange(group.summary.avg5d)} average, {group.summary.down5d} of {group.summary.count} down{closesTo(group.names)}
                    </span>
                  ) : null}
                </summary>
                <ul className="mb-2 divide-y divide-line/50">
                  {group.names.map((move) => (
                    <Name key={move.symbol} move={move} />
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
