'use client';

import { useEffect, useState } from 'react';

/** Today's date beside Customise. The city and weather are their own Home widget. */
export function HomeDate() {
  const [date, setDate] = useState('');
  useEffect(() => {
    setDate(new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', ''));
  }, []);
  // The height is kept before the date is read, so the row never jumps.
  return <p className="flex min-h-11 items-center text-sub text-ink-3">{date}</p>;
}
