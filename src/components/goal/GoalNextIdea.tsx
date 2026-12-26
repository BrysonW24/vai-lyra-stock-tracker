'use client';

import type { ReactNode } from 'react';
import { CannotTry } from '@/components/practice/CannotTry';
import { TryWithPretendMoney } from '@/components/practice/TryWithPretendMoney';
import { Action, Tag, TickerRow, kitLabelClass } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';
import { TryAgain } from '@/components/TryAgain';
import { displaySymbol } from '@/lib/format';
import { LIMIT_WORDS, ideaSource, shortDay, signedPct, type LoopIdea } from '@/lib/loop/idea';
import type { CardIdea } from '@/lib/loop/read-idea';
import { moneyNamed } from '@/lib/money-named';
import type { NotTried } from '@/lib/trading/can-try';
import type { PaperIdea } from '@/lib/trading/paper-idea';

/** Where a pretend trade started here is kept with it. */
const CAME_FROM: PaperIdea['cameFrom'] = 'goal_card';
const companies = (n: number) => `${n.toLocaleString('en-AU')} ${n === 1 ? 'company' : 'companies'}`;

/** One line on what sort of day it is, and one way on. */
function NoIdea({ line, more = [], action }: { line: string; more?: string[]; action: ReactNode }) {
  return (
    <>
      <p className="text-body font-semibold text-ink">{line}</p>
      {more.map((each) => <p key={each} className="text-sub text-ink-2">{each}</p>)}
      {action}
    </>
  );
}

interface TryProps {
  /** The sheet opens here: only once a trade started here can be kept. */
  twoTaps: boolean;
  /** The reader has an open pretend trade in it already. Null when their practice account could not be read, and then no trade is offered. */
  trying: boolean | null;
  /** Why the order could only be refused. Null when it can be placed. */
  cannotTry: NotTried | null;
}

function TheIdea({ idea, twoTaps, trying, cannotTry }: { idea: LoopIdea } & TryProps) {
  const { symbol, record, price, priced } = idea;
  return (
    <>
      <ul>
        <TickerRow
          symbol={symbol}
          company={idea.company}
          value={price ? moneyNamed(price.value, price.currency) : undefined}
          // The move is the last session's, so it is said with its day, never as today.
          sub={price?.change != null && priced ? `${signedPct(price.change)} on ${shortDay(priced.on)}` : undefined}
          subTone={price?.change == null || price.change === 0 ? 'flat' : price.change > 0 ? 'up' : 'down'}
          href={`/tickers/${symbol}`}
          prefetch={false}
          reasons={idea.reasons.map((reason) => ({ short: reason, long: reason }))}
        />
      </ul>
      {record ? (
        <p data-goal-next-facts className="text-sub text-ink-2">
          <span className="block font-semibold text-ink">{`${record.rose} of ${record.of} setups like this rose after costs in ${record.days} trading days`}</span>
          {/* The card's last line already says a past that held up promises nothing. */}
          {record.mark === 'passed' ? null : <span className="block">{LIMIT_WORDS[record.mark]}</span>}
        </p>
      ) : null}
      {/* The name can be from the Strong list and the count is a rise rate: both carry the one line on what the score is worth. Outside the row, since it is a link. */}
      <ScoreLabel />
      <div data-goal-next-risk className="grid gap-[8px]">
        <p className="text-sub font-semibold text-ink">What could go wrong</p>
        <p className="flex flex-wrap gap-[8px]">
          {[...idea.risks, ...idea.cautions].map((risk) => <Tag key={risk} kind="caution">{risk}</Tag>)}
        </p>
      </div>
      <ul data-goal-next-sources className="grid gap-[2px] text-small text-ink-3">
        {idea.sources.map(ideaSource).map((line) => <li key={line} className="break-words">{line}</li>)}
      </ul>
      {trying ? (
        // Every open position is there. Track Record lists only trades kept with an idea, and one made on the practice page has none.
        <Action quiet wide href="/paper-bot">See your pretend trade in it</Action>
      ) : trying === null ? (
        <>
          <p className="text-sub text-ink-2">Lyra could not check whether you are trying it already.</p>
          <TryAgain />
        </>
      ) : cannotTry ? (
        <CannotTry why={cannotTry} />
      ) : twoTaps ? (
        <TryWithPretendMoney symbol={symbol} cameFrom={CAME_FROM} />
      ) : (
        <Action quiet wide href={`/tickers/${symbol}`}>{`Open ${displaySymbol(symbol)} to try it with pretend money`}</Action>
      )}
      <p className="text-small text-ink-3"><Sentences plain headline="No order is placed." lines={['Past results do not predict the next one.']} /></p>
    </>
  );
}

/**
 * The goal card's last part on Home: one idea, its evidence, what could go wrong and one button. The company is the
 * one Test an idea shows, chosen by the one rule (loop/read-idea.ts), so it stays the same after it is tried: the
 * button then leads to that trade. With `twoTaps` the button's first tap opens the sheet and the second buys with
 * pretend money. A day without an idea says which kind of day it is. No order is placed either way.
 */
export function GoalNextIdea({ read, reached = false, ...tryIt }: { read: CardIdea; /** The goal is met, so nothing is next for it: it is called what Test an idea calls the same company. */ reached?: boolean } & TryProps) {
  const heading = reached ? "Today's idea" : 'Next for your goal';
  const radar = <Action quiet href="/radar">Open radar</Action>;
  return (
    <section aria-label={heading} data-goal-next={read.state} className="mt-[12px] grid gap-[8px] border-t border-line pt-[12px]">
      <h3 className={kitLabelClass}>{heading}</h3>
      {read.state === 'idea' ? (
        <TheIdea idea={read.idea} {...tryIt} />
      ) : read.state === 'none' ? (
        <NoIdea
          line="Nothing new worth a look today"
          more={[
            ...(read.pricesOn && read.lookedAt > 0 ? [`${companies(read.lookedAt)} checked on prices from ${shortDay(read.pricesOn)}`] : []),
            ...(read.unchecked > 0 ? [`${read.unchecked.toLocaleString('en-AU')} more could not be checked`] : []),
          ]}
          action={radar}
        />
      ) : read.state === 'weekend' ? (
        <NoIdea line="No new idea at the weekend" more={['Lyra looks again on Monday']} action={radar} />
      ) : (
        <NoIdea line="Today's idea could not be read just now" action={<TryAgain />} />
      )}
    </section>
  );
}
