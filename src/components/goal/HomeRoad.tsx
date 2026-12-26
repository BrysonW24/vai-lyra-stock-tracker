'use client';

import { useCallback, useEffect, useState } from 'react';
import { Action } from '@/components/ScreenKit';
import { SKELETON } from '@/components/phone/Figure';
import { NoGoalYet } from '@/components/goal/NoGoal';
import { NothingToDraw, RoadCredits, RoadFailed, RoadPicture, RoadSource } from '@/components/goal/RoadViews';
import type { GoalRoad } from '@/lib/goal-road';

/** A road slower than this is told as one that did not load. */
const ROAD_LIMIT_MS = 20_000;

/** Only a 502 is the market history. Every other refusal is about the reader or their goal, and says so. */
const REFUSED: Record<number, string> = { 401: 'You are signed out.', 404: 'You have no goal saved now.', 409: 'Your goal has changed.', 500: 'Your goal did not load.', 502: 'The market history did not load.' };
/** Trying again can't settle these. */
const NEXT: Record<number, { button: string; href: string }> = { 401: { button: 'Sign in', href: '/auth/login' }, 404: { button: 'Set a goal', href: '/goal/set' }, 409: { button: 'Open your goal', href: '/goal' } };

/** Home's goal card on its second half: the road to the saved goal, read when the reader switches to it. */
export function HomeRoad({ amountNow, currency }: { amountNow: number; currency: string }) {
  const [road, setRoad] = useState<GoalRoad | 'reading' | { refused: number }>('reading');
  const read = useCallback(
    async (still: () => boolean) => {
      const next = await fetch('/api/account/goal/road', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amountNow, currency }), signal: AbortSignal.timeout(ROAD_LIMIT_MS) })
        .then(async (res) => (res.ok ? ((await res.json()) as { road?: GoalRoad }).road : null) ?? { refused: res.status })
        .catch(() => ({ refused: 0 }));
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
  if ('refused' in road) {
    const next = NEXT[road.refused];
    return (
      <RoadFailed
        headline={REFUSED[road.refused] ?? 'The road did not load.'}
        retry={next ? <Action quiet wide href={next.href}>{next.button}</Action> : (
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
        )}
      />
    );
  }
  if (road.status === 'nothing') return <NothingToDraw lines={road.lines} button={road.button} />;
  if (road.status === 'too_few') return <NoGoalYet line="Your goal is too far away to draw a range" button="See what there is" href="/goal" quiet />;
  return (
    <>
      <RoadPicture road={road} />
      <div className="grid gap-[4px] px-[16px] pb-[12px] pt-[8px]">
        <RoadSource road={road} />
        <RoadCredits road={road} prices={road.todaysMoney} />
      </div>
    </>
  );
}
