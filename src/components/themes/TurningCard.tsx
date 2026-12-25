import { SourceLine } from '@/components/ScreenKit';
import { dayLabel } from '@/lib/local-day';
import { nameSpots, themeCount, turningPicture, type Turning } from '@/lib/market/turning';

const HEIGHT = 204;
const CORNERS = [['Behind, turning up', 'left-[8px] top-[4px]'], ['Ahead, gaining', 'right-[8px] top-[4px]'], ['Behind, falling', 'bottom-[4px] left-[8px]'], ['Ahead, slowing', 'bottom-[4px] right-[8px]']] as const;

/**
 * Each theme by whether it is ahead of the S&P 500 and whether that is growing (chart-options-4-5-6, option 5), with a
 * tail through its last three weeks. The ones the answer names are in colour,
 * each with its name beside its dot where there is a clear spot for it; the words above say them all.
 */
export function TurningCard({ turning, sample = false }: { turning: Turning; sample?: boolean }) {
  const { placed, answer, missing, label } = turningPicture(turning);
  const spots = nameSpots(placed, HEIGHT);
  return (
    <section aria-label="Ahead or behind, and turning" data-turning className="terminal-panel grid min-w-0 gap-[12px] rounded-panel p-[16px]">
      <div>
        <h2 className="text-body font-[650] text-ink">Ahead or behind, and turning</h2>
        <p className="text-sub text-ink-2">{`${themeCount(placed.length)} against the S&P 500 · tails show three weeks`}</p>
      </div>
      <div className="text-body font-semibold text-ink">{answer.map((line) => <p key={line}>{line}</p>)}</div>
      <div role="img" aria-label={label} className="relative overflow-hidden rounded-control border border-line text-small text-ink-3" style={{ height: HEIGHT }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <path d="M50 0V100M0 50H100" fill="none" className="stroke-line-strong" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          {placed.map(({ theme, at }) => (
            <polyline key={theme} points={at.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} fill="none" className="stroke-ink-3" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {CORNERS.map(([words, where]) => <span key={words} className={`absolute ${where}`}>{words}</span>)}
        {placed.flatMap(({ theme, at, named: isNamed }) => at.map(({ x, y }, i) => {
          const now = i === at.length - 1;
          return (
            <span
              key={`${theme}-${i}`}
              data-theme-dot={now ? theme : undefined}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${now ? `h-[9px] w-[9px] ${isNamed ? 'bg-blue-info' : 'bg-ink'}` : 'h-[4px] w-[4px] bg-ink-3'}`}
              style={{ left: `${x}%`, top: `${y}%` }}
            />
          );
        }))}
        {placed.map(({ theme, name, at }) => {
          const spot = spots.get(theme);
          if (!spot) return null;
          const { x, y } = at.at(-1)!;
          const across = { right: { left: `calc(${x}% + 8px)` }, left: { right: `calc(${100 - x}% + 8px)` }, middle: { left: `${x}%` } }[spot.side];
          return (
            <span
              key={theme}
              data-theme-name={theme}
              className={`absolute -translate-y-1/2 whitespace-nowrap font-semibold leading-[16px] text-ink ${spot.side === 'middle' ? '-translate-x-1/2' : ''}`}
              style={{ top: `calc(${y}% + ${spot.down}px)`, ...across }}
            >
              {name}
            </span>
          );
        })}
      </div>
      <div className="text-sub text-ink-2">
        <p>Across: ahead of or behind the index over 30 days.</p>
        <p>Up: gaining or losing ground this week.</p>
        <p>Ahead is not rising: a theme can beat a falling index and still lose money.</p>
        <p>{"A theme's figure is the plain average of its US companies."}</p>
        {missing.length ? <p>{`Too few prices to draw: ${missing.join(', ')}`}</p> : null}
      </div>
      <SourceLine words={`Prices: Yahoo Finance, weekly to ${dayLabel(turning.asOf)}${sample ? ' · Sample figures' : ''}`} />
    </section>
  );
}
