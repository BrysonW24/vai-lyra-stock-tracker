'use client';

import { useCallback, useEffect, useState } from 'react';
import { Action } from '@/components/ScreenKit';
import { SKELETON } from '@/components/phone/Figure';
import { NoGoalYet } from '@/components/goal/NoGoal';
import { NothingToDraw, RoadFailed, RoadPicture, RoadSource } from '@/components/goal/RoadViews';
import type { GoalRoad } from '@/lib/goal-road';

/** Home's goal card on its second half: the road to the saved goal, read when the reader switches to it. */
export function HomeRoad({ amountNow, currency }: { amountNow: number; currency: string }) {
  const [road, setRoad] = useState<GoalRoad | 'reading' | 'failed'>('reading');
  const read = useCallback(
    async (still: () => boolean) => {
      const next = await fetch('/api/account/goal/road', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amountNow, currency }) })
        .then((res) => (res.ok ? (res.json() as Promise<{ road?: GoalRoad }>) : null))
        .then((sent) => sent?.road ?? ('failed' as const))
        .catch(() => 'failed' as const);
      if (still()) setRoad(next);
    },
    [amountNow, currency],
  );
  useEffect(() => {
    let here = true;
    void read(() => here);
    return () => {
      here = false;
    };
  }, [read]);

  if (road === 'reading') {
    return (
      <div role="status" className="grid gap-[12px] p-[16px]">
        <span className="sr-only">Loading the road to your goal</span>
        <span aria-hidden data-skeleton className={`block h-[14px] w-3/5 ${SKELETON}`} />
        <span aria-hidden data-skeleton className={`block h-[34px] w-1/2 ${SKELETON}`} />
        <span aria-hidden data-skeleton className={`block h-[176px] ${SKELETON}`} />
      </div>
    );
  }
  if (road === 'failed') {
    return (
      <RoadFailed
        retry={
          <Action
            quiet
            wide
            onClick={() => {
              setRoad('reading');
              void read(() => true);
            }}
          >
            Try again
          </Action>
        }
      />
    );
  }
  if (road.status === 'nothing') return <NothingToDraw lines={road.lines} button={road.button} />;
  if (road.status === 'too_few') return <NoGoalYet line="Your goal is too far away to draw a range" button="See what there is" href="/goal" quiet />;
  return (
    <>
      <RoadPicture road={road} />
      <div className="px-[16px] pb-[12px] pt-[8px]"><RoadSource road={road} /></div>
    </>
  );
}
