'use client';

import { ReceiptText } from 'lucide-react';
import { PlainRow } from '@/components/ScreenKit';

/** Portfolio's way to what would be kept after tax. It never shows an amount, and what was typed there is not kept. */
export function AfterTaxRow() {
  return <PlainRow name="What you would keep after tax" second="Type your tax rate" icon={ReceiptText} chevron href="/portfolio/after-tax" />;
}
