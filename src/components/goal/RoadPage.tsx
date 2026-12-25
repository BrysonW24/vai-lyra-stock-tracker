import type { ReactNode } from 'react';
import { ListCard } from '@/components/ScreenKit';
import { MadeUpSwitch } from '@/components/goal/MadeUpControls';
import { RoadFan } from '@/components/goal/RoadFan';
import { AddingMore, DrawnFrom, EndedRows, NothingToDraw, RoadCredits, RoadLead, RoadSource, TooFew, WhyTwoCounts } from '@/components/goal/RoadViews';
import type { GoalRoad } from '@/lib/goal-road';

const CARD = 'terminal-panel rounded-panel';

/** chart-goal-fan-v3.html, frames 2 to 4: the picture and where the stretches ended first; two columns on a laptop. */
export function RoadPage({ road, names, beside = null }: { road: GoalRoad; names: number; /** Your months (goal-monthly-v3.html): under the road on a phone, in the second column on a laptop. */ beside?: ReactNode }) {
  if (road.status === 'nothing') return <><section className={CARD}><NothingToDraw lines={road.lines} button={road.button} /></section>{beside}</>;
  if (road.status === 'too_few') return <><TooFew road={road} /><RoadSource road={road} /><div className="px-[4px]"><RoadCredits road={road} /></div>{beside}</>;
  return (
    <div className="grid gap-[16px] lg:grid-cols-[3fr_2fr] lg:items-start">
      <div className="contents lg:grid lg:gap-[16px]">
        <section aria-label="Where those stretches ended" className={`${CARD} order-1 min-w-0 lg:order-none`}>
          {road.firstYears ? null : <div className="px-[16px] pt-[16px]"><MadeUpSwitch view="past" /></div>}
          {road.firstYears ? <RoadLead road={road} /> : (
            <>
              <div className="hidden lg:block"><RoadLead road={road} /></div>
              <div className="px-[16px] pb-[12px] pt-[12px] lg:hidden">
                <h2 className="text-body font-[650] text-ink">Where those stretches ended</h2>
                {road.todaysMoney ? <p className="text-small text-ink-3">In today&apos;s money.</p> : null}
              </div>
            </>
          )}
          <RoadFan road={road} tall />
          <ul className="px-[16px] pt-[8px] lg:hidden"><EndedRows road={road} /></ul>
        </section>
        <div className="order-4 lg:order-none"><RoadSource road={road} /></div>
        <div className="order-3 grid min-w-0 gap-[16px] lg:order-none">
          <DrawnFrom road={road} names={names} />
          {/* Every month but the last few starts a stretch, so the two together are the months of the history. */}
          {road.firstYears ? null : <WhyTwoCounts separate={road.separate} years={Math.floor((road.stretches + road.months - 1) / 12)} />}
        </div>
      </div>
      <div className="contents lg:grid lg:gap-[16px]">
        <div className="order-2 min-w-0 empty:hidden lg:order-none"><AddingMore road={road} /></div>
        <div className="hidden lg:block"><ListCard label="Where those stretches ended"><EndedRows road={road} /></ListCard></div>
        {beside ? <div className="order-5 min-w-0 lg:order-none">{beside}</div> : null}
      </div>
    </div>
  );
}
