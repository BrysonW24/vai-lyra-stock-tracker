'use client';

import { useEffect, useState } from 'react';
import { Tag } from '@/components/ScreenKit';

/**
 * Today's date beside Customise. The city and weather are their own Home widget. On sample figures
 * the amber Sample tag sits beside the date, as revision 3 draws it.
 */
export function HomeDate({ sample = false }: { sample?: boolean }) {
  const [date, setDate] = useState('');
  useEffect(() => {
    setDate(new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', ''));
  }, []);
  // One height in every state. The date keeps its line before it is read and never breaks across lines; under 375
  // there is no room for the tag beside it, so the tag sits straight under it: about 21 and 21, inside the row's 44.
  // From 375 it goes under in the same way when wide letters leave no room, and never under the Refresh button.
  return (
    <p className="flex min-h-11 flex-col items-start justify-center text-sub text-ink-3 min-[375px]:flex-row min-[375px]:flex-wrap min-[375px]:content-center min-[375px]:items-center min-[375px]:justify-start min-[375px]:gap-x-2">
      <span data-home-date className="min-h-[1.5em] whitespace-nowrap">{date}</span>
      {sample ? <Tag kind="caution">Sample</Tag> : null}
    </p>
  );
}
