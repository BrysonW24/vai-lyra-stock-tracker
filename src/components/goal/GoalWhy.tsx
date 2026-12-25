import type { ReactNode } from 'react';
import { Action, HeadlineFigure, ListCard, Notice, PlainRow, TextAction, TickerRow } from '@/components/ScreenKit';
import { MoveBars } from '@/components/ScreenKitCharts';
import { RangeBar, RangeKey } from '@/components/ScreenKitPlan';
import { Sentences } from '@/components/Sentences';
import { TryAgain } from '@/components/TryAgain';
import { SKELETON } from '@/components/phone/Figure';
import { dayMove } from '@/lib/day-move';
import { formatSharePrice, formatSignedPercent, formatWholeCurrency } from '@/lib/format';
import { MONTHS_NOT_LOADED } from '@/lib/goal-monthly';
import { barScale, dayWords, marketLine, sameSpan, unansweredName, unreadWords, type Added, type GoalWhy, type PathNow, type SharesMoved } from '@/lib/goal-why';
import { dayOfMove, moveWithDay } from '@/lib/home-words';
import { currencyOf } from '@/lib/portfolio-totals';
import type { PortfolioHolding, SignalRow } from '@/types/scanner';

const CARD = 'terminal-panel rounded-panel';
const TITLE = 'px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink';
const HAPPENED = { name: 'What happened', tone: 'own' } as const;

const whole = (currency: string) => (value: number) => formatWholeCurrency(value, currency);
const signed = (currency: string) => (value: number) => `${Math.round(value) > 0 ? '+' : ''}${formatWholeCurrency(value, currency)}`;

/** One of the path's two parts: what happened as the fill, what the path assumed as the mark. */
function PartBar({ name, happened, assumed, full, money }: { name: string; happened: number; assumed: number; full: number; money: (value: number) => string }) {
  const figure = `${money(happened)} of ${money(assumed)}`;
  return <RangeBar head={{ name, figure }} fills={[{ ...HAPPENED, share: happened / full }]} mark={{ at: assumed / full, known: true }} label={`${name} ${figure}`} />;
}

/** The two bars on one scale. A part that was not read, or that the path does not have, is left out. */
function PartBars({ why }: { why: GoalWhy }) {
  const money = whole(why.path.currency);
  const added = why.added && why.added.assumed + why.added.said > 0 ? why.added : null;
  const shares = 'unread' in why.shares ? null : why.shares;
  const full = barScale([added?.said ?? 0, shares?.moved ?? 0], [added?.assumed ?? 0, shares ? why.pathGrew : 0]);
  return (
    <div className="grid gap-[16px] px-[16px] pb-[12px]">
      {added ? <PartBar name="You added" happened={added.said} assumed={added.assumed} full={full} money={money} /> : null}
      {shares ? <PartBar name={shares.moved < 0 ? 'Your shares' : 'Your shares grew'} happened={shares.moved} assumed={why.pathGrew} full={full} money={money} /> : null}
      <RangeKey fill={HAPPENED} mark="What the path assumed" />
    </div>
  );
}

/** A month with no answer is not in the sum, so the way to answer it is beside the gap. Each row says what is not counted, never that a month was missed. */
function Unanswered({ added, currency }: { added: Added; currency: string }) {
  const { unanswered, asking, neverAsked } = added;
  const name = unansweredName(unanswered);
  return (
    <>
      {unanswered.length > 0 ? (
        <li className="flex min-h-[52px] items-center gap-3 border-b border-line py-1.5 last:border-b-0">
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold leading-6 text-ink">{name}</span>
            <span className="mt-0.5 block text-xs text-ink-3">{unanswered.length === 1 ? `Did you add your ${whole(currency)(unanswered[0]!.amount)}?` : 'Not counted until you answer'}</span>
          </span>
          {/* The month asked about on this visit is answered at the top of Your goal, a month before it in the list there. */}
          <TextAction label="Answer" ariaLabel={`Answer: ${name}`} href={asking ? '/goal' : '/goal#months'} />
        </li>
      ) : null}
      {neverAsked > 0 ? <PlainRow tall name={`Lyra did not ask about ${neverAsked} ${neverAsked === 1 ? 'month' : 'months'}`} second="Not counted in what you added" /> : null}
    </>
  );
}

const GAP = { ahead: 'Ahead of the path', behind: 'Behind the path', on_path: 'On the path' } as const;

/** The gap, and the parts it adds up from. */
function GapCard({ why }: { why: GoalWhy }) {
  const { path, added, rest } = why;
  const money = whole(path.currency);
  const other = rest !== null && Math.round(rest) !== 0 ? rest : null;
  return (
    <section data-why="gap" aria-label={GAP[path.status]} className={CARD}>
      <div className="px-[16px] pb-[12px] pt-[16px]">
        <HeadlineFigure label={GAP[path.status]} value={money(Math.abs(path.gap))} note={<Sentences plain headline={`${money(path.total)} now`} lines={[`The path says ${money(path.expected)}`]} />} />
      </div>
      <PartBars why={why} />
      <ul className="px-4">
        {/* What neither part explains is said as its own line, so the parts always add up to the gap. No cause is named: a starting amount typed a little wrong lands here too. */}
        {other !== null ? <PlainRow tall name="Everything else" second="The part not explained above" value={signed(path.currency)(other)} /> : null}
        {added ? <Unanswered added={added} currency={path.currency} /> : null}
      </ul>
    </section>
  );
}

/** What each row says of today: the price in the share's own currency, and the day's move. */
export interface TodayRow {
  price: string;
  move: string;
  tone: 'up' | 'down' | 'flat';
}

/** Today's price and move for each share held, read as Home's holdings rows read them. */
export function todayRows(holdings: readonly PortfolioHolding[], signals: readonly SignalRow[]): Record<string, TodayRow> {
  return Object.fromEntries(
    holdings.map((holding) => {
      const move = dayMove(holding.symbol, { signal: signals.find((signal) => signal.symbol === holding.symbol), holding });
      const placed = move ? moveWithDay(formatSignedPercent(move.pct), dayOfMove(move.day)) : null;
      return [holding.symbol, { price: formatSharePrice(holding.currentPrice, currencyOf(holding)), move: placed?.text ?? 'Move not read', tone: move && placed?.known ? (move.pct > 0 ? 'up' : move.pct < 0 ? 'down' : 'flat') : 'flat' } satisfies TodayRow];
    }),
  );
}

/** What each share added or took since the path started. Green and red here, with the figure printed. */
function SharesCard({ path, shares, today, rows }: { path: PathNow; shares: SharesMoved; today: string; rows: Record<string, TodayRow> }) {
  const money = signed(path.currency);
  const most = Math.max(...shares.shares.map((share) => Math.abs(share.change)), 0) || 1;
  return (
    <ListCard title={`Your shares since ${path.from}`}>
      {shares.shares.map(({ symbol, change, soldOn }) => {
        const row = soldOn === null ? rows[symbol] : undefined;
        const figure = money(change);
        return (
          <TickerRow
            key={symbol}
            symbol={symbol}
            note={<span data-share-change className="block whitespace-nowrap text-sub tabular-nums text-ink-2">{figure}</span>}
            value={soldOn === null ? (row?.price ?? '-') : 'Sold'}
            sub={soldOn === null ? (row?.move ?? 'Move not read') : dayWords(soldOn, today)}
            subTone={row?.tone ?? 'flat'}
            href={`/tickers/${symbol}`}
            prefetch={false}
            below={<RangeBar fills={[{ name: symbol, share: Math.abs(change) / most, tone: change < 0 ? 'negative' : 'positive' }]} label={`${symbol} ${figure}`} />}
          />
        );
      })}
    </ListCard>
  );
}

/** The path, the shares and the market over the same days. Beside each other: nothing here says one caused another. */
function MarketCard({ why, yours }: { why: GoalWhy; yours: number | null }) {
  const missing = why.indexes.filter((index) => index.pct === null).map((index) => index.name);
  const read = why.indexes.flatMap(({ name, pct }) => (pct === null ? [] : [{ name, pct }]));
  const rows = [...(why.pathPct === null ? [] : [{ name: 'Path', pct: why.pathPct }]), ...(yours === null ? [] : [{ name: 'Yours', pct: yours }]), ...read];
  const line = marketLine(yours, why.indexes);
  const title = sameSpan(why.path.startDate, why.today);
  return (
    <section data-why="market" aria-label={title} className={CARD}>
      <h2 className={TITLE}>{title}</h2>
      <div className="grid gap-[12px] px-[16px] pb-[16px] pt-[4px]">
        <MoveBars words label={title} rows={rows.map(({ name, pct }) => ({ name, value: pct, text: formatSignedPercent(pct) }))} />
        {line ? <p className="text-body text-ink">{line}</p> : null}
        {missing.length > 0 ? <p className="text-sub text-ink-2">{`${missing.join(' and ')} did not load.`}</p> : null}
      </div>
    </section>
  );
}

/**
 * Why a reader is ahead of or behind their path (goal-why-b-v3.html): the gap and its two parts, each share, and the
 * market over the same days. When a share cannot be read no reason is given, the share is named, and the part that
 * did load stays drawn.
 */
export function GoalWhyView({ why, rows, note }: { why: GoalWhy; rows: Record<string, TodayRow>; /** What the total leaves out. */ note?: string | null }) {
  const left = note ? <p className="px-[4px] text-small text-ink-3">{note}</p> : null;
  const monthsFailed = why.added === null ? <Notice kind="trouble" headline={MONTHS_NOT_LOADED.headline} lines={['So the reason is not whole.']} /> : null;
  if ('unread' in why.shares) {
    const said = unreadWords(why.shares.unread, why.path.from);
    const loaded = why.added !== null && why.added.assumed + why.added.said > 0;
    return (
      <div data-goal-why="failed" className="grid min-w-0 gap-[16px]">
        <Notice kind="trouble" {...said} />
        {monthsFailed}
        {said.link ? null : <TryAgain />}
        {loaded ? (
          <section data-why="loaded" aria-label="This part did load" className={CARD}>
            <h2 className={TITLE}>This part did load</h2>
            <div className="pt-[8px]"><PartBars why={why} /></div>
          </section>
        ) : null}
        {left}
      </div>
    );
  }
  const { shares } = why;
  const market = why.pathPct !== null || shares.pct !== null ? <MarketCard why={why} yours={shares.pct} /> : null;
  return (
    <div data-goal-why="whole" className="grid min-w-0 gap-[16px]">
      {monthsFailed ? <>{monthsFailed}<TryAgain /></> : null}
      {/* On a laptop the shares have the right side, and the gap and the market the left. */}
      <div className={`grid min-w-0 items-start gap-[16px] ${shares.shares.length > 0 ? 'lg:grid-cols-2 lg:grid-rows-[auto_1fr]' : ''}`}>
        <GapCard why={why} />
        {shares.shares.length > 0 ? (
          <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1"><SharesCard path={why.path} shares={shares} today={why.today} rows={rows} /></div>
        ) : null}
        {market}
      </div>
      {left}
    </div>
  );
}

/** The day a path starts: nothing to compare, so two empty bars with a mark each, and the day of the first look. */
export function GoalWhyFirstDay({ path, assumes, today }: { path: PathNow; assumes: { added: number; grew: number }; today: string }) {
  const money = whole(path.currency);
  const full = barScale([], [assumes.added, assumes.grew]);
  return (
    <div data-goal-why="first-day" className="grid min-w-0 gap-[16px]">
      <section aria-label="First look" className={CARD}>
        <div className="px-[16px] pb-[12px] pt-[16px]">
          <HeadlineFigure label="First look" value={dayWords(path.firstLook, today)} note="Nothing to compare yet" />
        </div>
        <div className="grid gap-[16px] px-[16px] pb-[16px]">
          {assumes.added > 0 ? <PartBar name="You added" happened={0} assumed={assumes.added} full={full} money={money} /> : null}
          <PartBar name="Your shares grew" happened={0} assumed={assumes.grew} full={full} money={money} />
          <RangeKey mark="What the path assumes by then" />
        </div>
      </section>
      <Action quiet wide href="/goal">Back to your goal</Action>
    </div>
  );
}

const Bar = ({ size }: { size: string }) => <span aria-hidden className={`block ${SKELETON} ${size}`} />;
const Outline = ({ children }: { children: ReactNode }) => <div className={`${CARD} grid gap-[16px] p-[16px]`}>{children}</div>;

/** While the closes are read: the two cards in outline, under the page's own name. */
export function GoalWhyOutline() {
  return (
    <div role="status" data-goal-why="loading" className="grid min-w-0 items-start gap-[16px] lg:grid-cols-2">
      <span className="sr-only">Loading the reason</span>
      <Outline><Bar size="h-[12px] w-2/5" /><Bar size="h-[34px] w-1/2" /><Bar size="h-[14px] w-[70%]" /><Bar size="h-[28px] w-full" /><Bar size="h-[28px] w-full" /></Outline>
      <Outline><Bar size="h-[44px] w-full" /><Bar size="h-[44px] w-full" /><Bar size="h-[44px] w-full" /></Outline>
    </div>
  );
}
