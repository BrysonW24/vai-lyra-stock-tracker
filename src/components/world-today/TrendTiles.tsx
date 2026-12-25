import Link from 'next/link';
import { TREND_WORDS } from '@/lib/world-today/words';

export type TrendMark = keyof typeof TREND_WORDS;

/** One market's tile: its short name over the way it points. `mark` null is a chart with no trend to show, and `why` says why. */
export type TrendTile = { id: string; short: string; name: string; mark: TrendMark | null; why?: string };

const FILL = { up: 'bg-positive/30', flat: 'bg-well', down: 'bg-negative/30' } as const;
const SHAPE = { up: 'M0 9 5 1l5 8z', flat: 'M0 4h10v3H0z', down: 'M0 1l5 8 5-8z' } as const;
const SHAPE_FILL = { up: 'fill-positive', flat: 'fill-ink-3', down: 'fill-negative' } as const;

/**
 * Markets as small tiles, as daily-charts/index.html draws the wall: three across on the smallest phones, four from 375
 * and more on a laptop. A tile is never under 74px, which leaves every name the 66px that fit.test.ts holds it to, so none
 * is cut. Direction shows by shape as well as colour. Each opens the chart's page. `label` names the list, `frame` what a
 * tile's direction is of ("week trend").
 */
export function TrendTiles({ tiles, label, frame }: { tiles: TrendTile[]; label: string; frame?: string }) {
  return (
    <ul aria-label={label} className="grid grid-cols-[repeat(auto-fill,minmax(74px,1fr))] gap-[4px]">
      {tiles.map(({ id, short, name, mark, why }) => (
        <li key={id} className="min-w-0">
          <Link
            href={`/world/${id}`}
            prefetch={false}
            title={name}
            aria-label={`${name}, ${mark ? `${frame ? `${frame} ` : ''}${TREND_WORDS[mark]}` : why}`}
            data-mark={mark ?? 'none'}
            className={`grid min-h-[44px] content-between rounded-[6px] py-[4px] pl-[4px] pr-[3px] text-small font-medium transition hover:opacity-80 ${mark ? `${FILL[mark]} text-ink` : 'border border-dashed border-line-strong text-ink-3'}`}
          >
            <span className="truncate">{short}</span>
            {mark ? (
              <svg aria-hidden viewBox="0 0 10 10" className={`h-[10px] w-[10px] ${SHAPE_FILL[mark]}`}>
                <path d={SHAPE[mark]} />
              </svg>
            ) : (
              <span className="truncate">{why}</span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
