'use client';

import { TryWithPretendMoney } from '@/components/practice/TryWithPretendMoney';
import { TickerRow, kitLabelClass } from '@/components/ScreenKit';
import { dayMove } from '@/components/simple/SimpleSetups';
import type { GoalIdea } from '@/lib/goal-next-idea';
import type { PaperIdea } from '@/lib/trading/paper-idea';

/** Where a pretend trade started here is kept with it. */
const CAME_FROM: PaperIdea['cameFrom'] = 'goal_card';

/**
 * The goal card's last part on Home: one idea, its evidence and one button (review fix list row 17). The row is the
 * one "Ones to watch" draws for the same name, so the two never disagree; under it sit the count from past setups
 * and the next results day, each only when it is a stored fact. The button's first tap opens the sheet and the
 * second buys with pretend money: no order is placed.
 */
export function GoalNextIdea({ idea, company, price }: { idea: GoalIdea; /** The name's company line and its price, as Ones to watch writes them. */ company: string; price: string }) {
  const { signal, reasons, count, results } = idea;
  const move = dayMove(signal);
  const facts = [count, results].filter((fact): fact is string => fact !== null);
  return (
    <section aria-label="Next for your goal" data-goal-next className="mt-[12px] grid gap-[8px] border-t border-line pt-[12px]">
      <h3 className={kitLabelClass}>Next for your goal</h3>
      <ul>
        <TickerRow
          symbol={signal.symbol}
          company={company}
          value={price}
          sub={move.text}
          subTone={move.tone}
          href={`/tickers/${signal.symbol}`}
          prefetch={false}
          reasons={reasons}
        />
      </ul>
      {facts.length > 0 ? <p data-goal-next-facts className="text-sub text-ink-2">{facts.join(' · ')}</p> : null}
      <TryWithPretendMoney symbol={signal.symbol} cameFrom={CAME_FROM} />
      <p className="text-small text-ink-3">No order is placed. Past results do not predict the next one.</p>
    </section>
  );
}
