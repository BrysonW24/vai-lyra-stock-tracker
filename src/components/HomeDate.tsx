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
  // The height is kept before the date is read, so the row never jumps.
  return (
    <p className="flex min-h-11 items-center gap-2 text-sub text-ink-3">
      {date}
      {sample ? <Tag kind="caution">Sample</Tag> : null}
    </p>
  );
}
