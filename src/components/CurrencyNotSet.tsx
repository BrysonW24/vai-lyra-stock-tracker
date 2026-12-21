import Link from 'next/link';
import { Notice } from '@/components/ScreenKit';
import { currencyNotSetLines } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

/** Where the reader sets the currency their cash is in: the same setup step "Your money" opens. */
export const CURRENCY_SETUP_HREF = '/onboarding?beat=capital&only=1';

/**
 * Said when the reader has not saved a currency. Lyra does not guess one (never US dollars), so
 * their cash is left out until they set it. A book total is still drawn, so the line says what
 * the total really does (see `currencyNotSetLines`). Prices of companies stay in the currency the
 * company trades in. A screen with its own words passes `leftOut`.
 */
export function CurrencyNotSet({ leftOut, holdings = [], hasCash }: { leftOut?: string; holdings?: PortfolioHolding[]; hasCash?: boolean }) {
  const lines = leftOut ? [leftOut] : currencyNotSetLines(holdings, hasCash);
  if (!lines.length) return null;
  return (
    <div className="space-y-2">
      <Notice kind="caution" headline="Your currency isn't set." lines={lines} />
      <Link href={CURRENCY_SETUP_HREF} className="inline-block py-[calc((44px-1lh)/2)] text-sub text-blue-info underline underline-offset-2 hover:text-ink">
        Set it in Your money
      </Link>
    </div>
  );
}
