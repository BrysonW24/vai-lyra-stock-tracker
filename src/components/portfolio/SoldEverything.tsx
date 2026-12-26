'use client';

import { useEffect, useState } from 'react';
import { PieChart } from 'lucide-react';
import { AfterTaxRow } from '@/components/portfolio/AfterTaxRow';
import { PortfolioFrame } from '@/components/portfolio/PortfolioFrame';
import { SoldSharesRow } from '@/components/portfolio/SoldSharesRow';
import { ListCard } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { readSold } from '@/lib/true-return/read-sold';

/**
 * Portfolio's Look closer card for a book with nothing in it now: the one return, on the shares sold, and the way to the
 * saved sales. Not there when no sale is saved. A read that failed still shows the card, whose return then says so.
 */
export function SoldEverything({ account, salesKept, base }: {
  account: boolean;
  /** The sales are in an account. Otherwise they are in this device's trade log. */
  salesKept: boolean;
  base: string | null;
}) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let here = true;
    void readSold(salesKept).then((sold) => here && setShow(sold === null || sold.symbols.length > 0));
    return () => {
      here = false;
    };
  }, [salesKept]);
  if (!show) return null;
  return (
    <ListCard title="Look closer">
      <OpeningRow name="How your book is split" icon={PieChart} chevron="right">
        <PortfolioFrame holdings={[]} account={account} salesKept={salesKept} base={base} />
      </OpeningRow>
      <AfterTaxRow />
      {salesKept && <SoldSharesRow />}
    </ListCard>
  );
}
