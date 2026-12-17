import Link from 'next/link';
import { Notice } from '@/components/ScreenKit';

/** Where the reader sets the currency their cash is in: the same setup step "Your money" opens. */
export const CURRENCY_SETUP_HREF = '/onboarding?beat=capital&only=1';

/**
 * Said when the reader has not saved a currency. Lyra does not guess one (never US dollars), so
 * their cash and totals are left out until they set it. Prices of companies stay in the currency
 * the company trades in.
 */
export function CurrencyNotSet({ leftOut = 'Your cash and book total are left out until then.' }: { leftOut?: string }) {
  return (
    <div className="space-y-2">
      <Notice kind="caution" headline="Your currency isn't set." lines={[leftOut]} />
      <Link href={CURRENCY_SETUP_HREF} className="inline-block py-[calc((44px-1lh)/2)] text-sub text-blue-info underline underline-offset-2 hover:text-ink">
        Set it in Your money
      </Link>
    </div>
  );
}
