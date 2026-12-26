/**
 * The four cards of the Test an idea page (goal-test-loop-b-v3.html), each a kit card with one picture: the real goal
 * against its path, today's idea with its past setups one by one, the pretend trades under way, and whether the newest
 * one paid. Each card's head opens the page that already has the whole of it. Real and pretend never mix: the goal is
 * tagged Real and the two trade cards Pretend. A loss is drawn and worded at the same size as a gain.
 */
import { CircleCheck, Flag, FlaskConical, Lightbulb, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { NoGoalYet } from '@/components/goal/NoGoal';
import { Action, EndsLine, HeadlineFigure, HeadlineRow, IconTile, KeyValueLine, Notice, Tag, TickerRow, type TagKind, type TileGroup } from '@/components/ScreenKit';
import { AgainstIndexChart } from '@/components/ScreenKitCharts';
import { ColumnKeys, ColumnsChart } from '@/components/ScreenKitColumns';
import { RangeBar } from '@/components/ScreenKitPlan';
import { ProgressTrack, TrackKey } from '@/components/ScreenKitTracks';
import { TryAgain } from '@/components/TryAgain';
import { setupKind } from '@/lib/circle/goal-bars';
import type { GoalSource, LoopGoal } from '@/lib/loop/goal';
import { LIMIT_WORDS, type LoopSource, type TodaysIdea } from '@/lib/loop/idea';
import { CHECK_MARKS, type PaidResult, type TryingRow } from '@/lib/loop/trades';
import { moneyNamed, wholeMoneyNamed } from '@/lib/money-named';

const CARD = 'terminal-panel rounded-panel';
const PAD = 'grid gap-[12px] px-[16px] pb-[16px]';

/** "23 Jun": the day and month of a YYYY-MM-DD day, whatever the reader's zone. */
export const shortDay = (day: string): string => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const signedPct = (n: number): string => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n).toFixed(1)}%`;

/** "22 Dec", or "19 to 22 Dec" when the days differ. */
const dayRange = (from: string, to: string): string => (from === to ? shortDay(to) : `${shortDay(from)} to ${shortDay(to)}`);

/** Where a card's figures come from and their day, one short line each, under the figures they are for. */
function Sources({ lines }: { lines: string[] }) {
  if (!lines.length) return null;
  return (
    <ul data-loop-sources className="grid gap-[2px] text-small text-ink-3">
      {lines.map((line) => (
        <li key={line} className="break-words">{line}</li>
      ))}
    </ul>
  );
}

const ideaSource = (each: LoopSource): string => `${each.about}: ${each.source}, ${shortDay(each.on)}${each.close ? ' close' : ''}`;
const goalSource = (each: GoalSource): string => (each.from && each.to ? `${each.text}, ${dayRange(each.from, each.to)}` : each.text);

const STEPS: Array<{ name: string; icon: LucideIcon; group: TileGroup }> = [
  { name: 'Your goal', icon: Flag, group: 'desk' },
  { name: "Today's idea", icon: Lightbulb, group: 'discover' },
  { name: 'Trying now', icon: FlaskConical, group: 'practice' },
  { name: 'Did it pay?', icon: CircleCheck, group: 'learn' },
];

/** The same four steps as the cards under it, as four marks on a line. A step with nothing in it yet is faint. */
export function LoopSteps({ on }: { on: [boolean, boolean, boolean, boolean] }) {
  const filled = STEPS.filter((_, i) => on[i]).map((step) => step.name);
  return (
    <div role="img" aria-label={`Four steps: ${STEPS.map((step) => step.name).join(', ')}. ${filled.length ? `With something in: ${filled.join(', ')}` : 'Nothing in any yet'}`} className="flex items-center gap-[8px] px-[4px]">
      {STEPS.map((step, i) => (
        <span key={step.name} className="contents">
          {i > 0 ? <span aria-hidden className={`h-[2px] min-w-[12px] flex-1 rounded-full ${on[i] ? 'bg-line-strong' : 'bg-line'}`} /> : null}
          <span data-loop-step={on[i] ? 'on' : 'off'} className={on[i] ? '' : 'opacity-40'}>
            <IconTile icon={step.icon} group={step.group} />
          </span>
        </span>
      ))}
    </div>
  );
}

/** A card's head: its tile, its name, Real or Pretend, and the way to the page that has all of it. */
function Head({ step, href, tag, meta }: { step: number; href: string; tag?: { label: string; kind?: TagKind }; meta?: string }) {
  const { name, icon, group } = STEPS[step];
  return (
    <ul className="px-[16px]">
      <HeadlineRow title={name} icon={icon} group={group} href={href} tag={tag} meta={meta} metaWraps />
    </ul>
  );
}

const REAL = { label: 'Real', kind: 'info' as const };
const PRETEND = { label: 'Pretend', kind: 'plain' as const };

/** A part that could not be read. The other cards are still drawn. */
function Failed({ what }: { what: string }) {
  return (
    <div className={PAD}>
      <Notice kind="trouble" headline={`${what} could not be read just now.`} lines={['The rest of this page is not changed by that.']} />
      <TryAgain />
    </div>
  );
}

export function LoopGoalCard({ goal }: { goal: LoopGoal }) {
  if (goal.state === 'signed_out') return null;
  return (
    <section className={CARD} data-loop-card="goal">
      <Head step={0} href={goal.state === 'none' ? '/goal/set' : '/goal'} tag={REAL} />
      {goal.state === 'none' ? (
        <NoGoalYet />
      ) : goal.state === 'unread' ? (
        <Failed what="Your goal" />
      ) : goal.state === 'no_standing' ? (
        <div className={PAD}>
          {goal.lines.map((line) => (
            <p key={line} className="text-sub text-ink-2">{line}</p>
          ))}
        </div>
      ) : (
        <div className={PAD}>
          <HeadlineFigure label={goal.label} value={goal.figure} />
          <EndsLine left={`Since ${shortDay(goal.since.day)}`} right={goal.since.change} />
          {goal.bar ? <RangeBar fills={[{ name: 'What you have', share: goal.bar.have, tone: 'blue' }]} mark={{ at: goal.bar.path, name: 'Your path' }} label={goal.says} /> : null}
          <Sources lines={goal.sources.map(goalSource)} />
        </div>
      )}
    </section>
  );
}

/** A setup's colour, by the rule that counts how many rose: up, but not past its costs, did not. */
const SETUP_TONE = { rose: 'positive', fell: 'negative', flat: 'quiet' } as const;

/**
 * Today's idea: the company and its price, then what setups like it did, one column for each, worst to best. Under it
 * the limit of that evidence, the reasons and the risks as tags, and `action`: the one main button on the page. It
 * shows evidence and risk; no line says to buy. `trying` is set once the reader has a pretend trade in it.
 */
export function LoopIdeaCard({ read, trying, action }: { read: TodaysIdea; trying: boolean; action: (symbol: string) => ReactNode }) {
  if (read.state === 'failed') {
    return (
      <section className={CARD} data-loop-card="idea">
        <Head step={1} href="/radar" />
        <Failed what="Today's idea" />
      </section>
    );
  }
  if (read.state === 'none') {
    return (
      <section className={CARD} data-loop-card="idea">
        <Head step={1} href="/radar" />
        <div className={PAD}>
          <p className="text-body font-semibold text-ink">Nothing new worth a look today</p>
          <Action quiet href="/radar">Open radar</Action>
        </div>
      </section>
    );
  }
  const { idea } = read;
  const { record } = idea;
  const moves = record?.moves ?? null;
  const setups = (moves ?? []).map((move) => ({ value: move, tone: SETUP_TONE[setupKind(move, idea.cost ?? 0)] }));
  return (
    <section className={CARD} data-loop-card="idea">
      <Head step={1} href={`/tickers/${idea.symbol}`} />
      <ul className="px-[16px]">
        <TickerRow
          symbol={idea.symbol}
          company={idea.company}
          value={idea.price ? moneyNamed(idea.price.value, idea.price.currency) : undefined}
          // The move is the last session's, which on a Monday in Sydney is Friday's: it is said with its day, never as today.
          sub={idea.price?.change != null && idea.priced ? `${signedPct(idea.price.change)} on ${shortDay(idea.priced.on)}` : undefined}
          tone={idea.price?.change == null || idea.price.change === 0 ? 'flat' : idea.price.change > 0 ? 'up' : 'down'}
        />
      </ul>
      {trying ? (
        <div className={PAD}>
          <p className="text-body font-semibold text-ink">You are trying it</p>
          <Sources lines={idea.sources.filter((each) => each.about === 'Price').map(ideaSource)} />
        </div>
      ) : (
        <div className={PAD}>
          {record ? (
            <>
              <HeadlineFigure label="Setups like this" value={`${record.rose} of ${record.of} rose`} note={`In ${record.days} trading days, after ${idea.cost !== null ? `${idea.cost}% ` : ''}costs`} />
              {moves ? (
                <ColumnsChart
                  columns={setups.map((setup, i) => ({ name: `Setup ${i + 1}`, ...setup }))}
                  label={`The ${moves.length} past setups, worst to best: ${moves.map(signedPct).join(', ')}`}
                  format={(value) => `${value}%`}
                  foot={[{ says: 'Worst', edge: 0 }, { says: 'Best', edge: moves.length }]}
                />
              ) : null}
              {setups.some(({ tone }) => tone === 'quiet') ? <ColumnKeys label="What grey means" keys={[{ tone: 'quiet', says: 'Up, but not past its costs' }]} /> : null}
              <p className="text-small text-ink-2">{LIMIT_WORDS[record.mark]}</p>
            </>
          ) : null}
          {idea.reasons.length + idea.risks.length + idea.cautions.length > 0 ? (
            <p className="flex flex-wrap gap-[8px]">
              {idea.reasons.map((reason) => <Tag key={reason}>{reason}</Tag>)}
              {[...idea.risks, ...idea.cautions].map((risk) => <Tag key={risk} kind="caution">{risk}</Tag>)}
            </p>
          ) : null}
          <Sources lines={idea.sources.map(ideaSource)} />
          {action(idea.symbol)}
        </div>
      )}
    </section>
  );
}

export type TradesState = 'ready' | 'none' | 'failed';

/** Every kept check is read from Yahoo Finance closes by the nightly job (paper_idea_outcomes.py): the words the trade's own page uses. */
const RESULT_PRICES = 'Prices: Yahoo Finance';

/** The pretend trades still under way: how far each is through its 60 trading days, with a mark at its day 5 and day 20 checks, and the day of the next one. */
export function LoopTryingCard({ state, rows }: { state: TradesState; rows: TryingRow[] }) {
  if (state === 'failed') {
    return (
      <section className={CARD} data-loop-card="trying">
        <Head step={2} href="/paper-bot" tag={PRETEND} />
        <Failed what="Your pretend trades" />
      </section>
    );
  }
  if (!rows.length) {
    return (
      <section className={CARD} data-loop-card="trying">
        <Head step={2} href="/paper-bot" meta="Nothing yet" />
      </section>
    );
  }
  return (
    <section className={CARD} data-loop-card="trying">
      <Head step={2} href="/paper-bot" tag={PRETEND} />
      <div className={PAD}>
        {rows.map((row) => {
          const next = row.nextOn ? `Next ${shortDay(row.nextOn)}` : 'Next check not dated';
          return (
            <div key={row.id} className="grid gap-[6px]">
              <EndsLine left={row.symbol} right={next} />
              {row.gone !== null ? (
                <ProgressTrack share={row.gone} ticks={[...CHECK_MARKS]} tone="accent" label={`${row.symbol}: ${Math.round(row.gone * 100)}% of the way through its 60 trading days: ${next.toLowerCase()}, the day ${row.nextDays} check`} />
              ) : null}
            </div>
          );
        })}
        {/* One key for every bar: the marks are the day 5 and day 20 checks. Left out when no row has a bar. */}
        {rows.some((row) => row.gone !== null) ? <TrackKey>Days 5, 20</TrackKey> : null}
      </div>
    </section>
  );
}

/**
 * Did the newest pretend trade with a result pay: "Yes." or "No." first, at the same size, then what the pretend
 * money became, the share against its fund as two lines through the checks that are in, and the count ahead and
 * behind. Counts, never a rate.
 */
export function LoopPaidCard({ state, result, counts, countsTo = null }: { state: TradesState; result: PaidResult | null; counts: string | null; /** The day the count is counted to (`checkedTo`), as YYYY-MM-DD. */ countsTo?: string | null }) {
  if (state === 'failed') return null;
  if (!result) {
    return (
      <section className={CARD} data-loop-card="paid">
        <Head step={3} href="/track-record" meta="First answer 5 trading days after you try" />
      </section>
    );
  }
  const answer = result.paid === 'yes' ? 'Yes.' : result.paid === 'no' ? 'No.' : result.paid === 'level' ? 'Level.' : 'Not known.';
  const span = `${result.days} trading days`;
  const { sold } = result;
  // The day of the last check that is in, as the trade's own page words it. After a sale with no later check it names no close.
  const checked = result.to && (!sold || result.to > sold.on) ? result.to : null;
  return (
    <section className={CARD} data-loop-card="paid">
      <Head step={3} href="/track-record" tag={PRETEND} />
      <div className={PAD}>
        {sold ? (
          // Sold: the answer is the sale's own move. What the share did afterwards is drawn under it, and is not money made.
          <HeadlineFigure label={`${answer} ${result.symbol}, sold ${shortDay(sold.on)}`} value={sold.pct === null ? (sold.splitsUnread ? 'Not known' : 'No price') : signedPct(sold.pct)} note={`The share since you bought: ${signedPct(result.pct)} after ${span}`} />
        ) : result.money ? (
          <HeadlineFigure label={`${answer} ${result.symbol}, ${wholeMoneyNamed(result.money.from, result.currency)} became`} value={wholeMoneyNamed(result.money.to, result.currency)} note={`After ${span}`} />
        ) : (
          <HeadlineFigure label={`${answer} ${result.symbol} after ${span}`} value={signedPct(result.pct)} />
        )}
        <AgainstIndexChart
          own={result.own}
          index={result.index}
          days={result.to ? [shortDay(result.from), shortDay(result.to)] : [shortDay(result.from)]}
          label={`${result.symbol} ${signedPct(result.pct)} over ${span}${result.indexPct !== null && result.fund ? `, the ${result.fund} ${signedPct(result.indexPct)}` : ''}, as straight lines between the checks`}
        />
        <EndsLine left={`${result.symbol} ${signedPct(result.pct)}`} right={result.indexPct !== null && result.fund ? `${result.fund} ${signedPct(result.indexPct)}` : 'Fund not read'} />
        {counts ? <KeyValueLine label={`Your trades against the fund${countsTo ? `, to ${shortDay(countsTo)}` : ''}`} value={counts} /> : null}
        <Sources lines={[`${RESULT_PRICES}${checked ? `, close of ${shortDay(checked)}` : ''}`, 'Before dividends and fees']} />
      </div>
    </section>
  );
}
