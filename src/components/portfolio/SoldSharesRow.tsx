'use client';

import { useEffect, useState } from 'react';
import { ReceiptText } from 'lucide-react';
import { PlainRow } from '@/components/ScreenKit';
import { readSales, salesCount, type SalesRead } from '@/lib/saved-sales-client';

/**
 * Portfolio's way to the sales a broker import saved (broker-sales-v3.html, 2a), in an account that has some. A read
 * that failed still shows the row and says so; an account with none, or no account, has no row.
 */
export function SoldSharesRow() {
  const [read, setRead] = useState<SalesRead>({ state: 'loading' });
  useEffect(() => {
    let here = true;
    void readSales().then((next) => here && setRead(next));
    return () => {
      here = false;
    };
  }, []);
  if (read.state !== 'failed' && !(read.state === 'ready' && read.sales.length)) return null;
  return (
    <PlainRow
      name="Shares you sold"
      second={read.state === 'failed' ? 'Your sales could not be loaded' : `${salesCount(read.sales.length)} saved from your broker files`}
      icon={ReceiptText}
      chevron
      href="/portfolio/sold"
      uncounted
    />
  );
}
