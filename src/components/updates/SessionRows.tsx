import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { HeadlineFigure, ICON, PlainRow, Tag, TickerRow } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { formatMove } from '@/lib/updates/flat-band';
import type { SessionView, ViewName } from '@/lib/updates/session-view';
import { panelClass, statLabelClass } from '@/lib/ui';

const STRONG_SHOWN = 8;

const subtitle = (name: ViewName) => (name.company ? `${name.company} · ${name.group}` : name.group);
const tickerHref = (symbol: string) => `/tickers/${encodeURIComponent(symbol)}`;

/** The session as a figure, the strong setups as rows, then moves and groups folded. */
export function SessionRows({ view }: { view: SessionView }) {
  const fresh = view.strong.filter((name) => name.isNew).length;
  const changes = [fresh ? `${fresh} new` : '', view.left.length ? `${view.left.length} left` : ''].filter(Boolean).join(' · ');
  const rows = [
    ...view.strong.slice(0, STRONG_SHOWN).map((name) => ({ name, mark: name.isNew ? 'New' : null })),
    ...view.left.map((name) => ({ name, mark: 'Left' })),
  ];
  const moveRow = (name: ViewName & { move: number }) => (
    <TickerRow key={name.symbol} symbol={name.symbol} company={subtitle(name)} value={formatMove(name.move)} tone={name.move > 0 ? 'up' : 'down'} href={tickerHref(name.symbol)} />
  );
  const [best] = view.rises;
  const [worst] = view.falls;
  const top = view.groups[0];
  const bottom = view.groups.length > 1 ? view.groups[view.groups.length - 1] : undefined;

  return (
    <>
      {view.middle !== null && (
        <div className={`${panelClass} p-4`}>
          <HeadlineFigure
            label="Middle move"
            value={formatMove(view.middle)}
            note={`${view.up} higher · ${view.down} lower${view.flat ? ` · ${view.flat} flat` : ''} · ${view.names} names read`}
          />
        </div>
      )}

      <section className={`${panelClass} px-4`} aria-labelledby="strong-setups">
        <div className="flex items-center justify-between gap-2 border-b border-line">
          <h2 id="strong-setups" className={statLabelClass}>
            Strong setups
          </h2>
          <span className="ml-auto text-xs text-ink-3">{changes}</span>
          <Link href="/radar" className="-mr-2 grid min-h-11 min-w-11 place-items-center text-ink-2">
            <ChevronRight size={ICON.body} strokeWidth={ICON.stroke} aria-hidden />
            <span className="sr-only">Open radar</span>
          </Link>
        </div>
        {rows.length ? (
          <ul>
            {rows.map(({ name, mark }) => (
              <TickerRow
                key={name.symbol}
                symbol={name.symbol}
                company={subtitle(name)}
                score={name.score}
                word={mark !== 'Left'}
                note={mark ? <Tag kind={mark === 'New' ? 'good' : 'caution'}>{mark}</Tag> : null}
                href={tickerHref(name.symbol)}
              />
            ))}
            {view.strong.length > STRONG_SHOWN ? <PlainRow name={`${view.strong.length - STRONG_SHOWN} more strong`} value="Radar" href="/radar" /> : null}
          </ul>
        ) : (
          <p className="py-3 text-sm text-ink-2">No strong setups at this close.</p>
        )}
      </section>

      {(best || worst || top) && (
        <ul className={`${panelClass} px-4`}>
          {(best || worst) && (
            <OpeningRow
              name="Biggest moves"
              second={[best ? `Up to ${formatMove(best.move)}` : '', worst ? `down to ${formatMove(worst.move)}` : ''].filter(Boolean).join(' · ')}
            >
              {view.rises.length ? <h3 className={statLabelClass}>Up</h3> : null}
              <ul>{view.rises.map(moveRow)}</ul>
              {view.falls.length ? <h3 className={`${statLabelClass} mt-2`}>Down</h3> : null}
              <ul>{view.falls.map(moveRow)}</ul>
            </OpeningRow>
          )}
          {top && (
            <OpeningRow name="By group" second={[top, bottom].map((group) => (group ? `${group.name} ${formatMove(group.mean)}` : '')).filter(Boolean).join(' · ')}>
              <ul>
                {view.groups.map((group) => (
                  <PlainRow key={group.name} name={group.name} value={formatMove(group.mean)} tone={group.mean > 0 ? 'up' : group.mean < 0 ? 'down' : 'flat'} />
                ))}
              </ul>
            </OpeningRow>
          )}
        </ul>
      )}
    </>
  );
}
