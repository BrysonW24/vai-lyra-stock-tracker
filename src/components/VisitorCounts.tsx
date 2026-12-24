'use client';

import { usePathname } from 'next/navigation';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { pagePattern, withoutAddress } from '@/lib/page-pattern';

/**
 * Vercel's page views and page speeds, told which kind of page it was and never its address.
 *
 * Both packages send two things about a page: its address, which `beforeSend` cuts, and a `route` they work out
 * themselves, which `beforeSend` cannot change and which is the full address on a page they don't know. So `route` is
 * given here too. Their types leave it out; the parts spread their props last, and the test checks what they send.
 */
export function VisitorCounts() {
  const page = { route: pagePattern(usePathname()) };
  return (
    <>
      <Analytics beforeSend={withoutAddress} {...page} />
      <SpeedInsights beforeSend={withoutAddress} {...page} />
    </>
  );
}
