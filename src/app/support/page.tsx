import Link from 'next/link';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { BrandBar, ICON, ListCard, NumberTile } from '@/components/ScreenKit';
import { BRAND_NAME } from '@/lib/brand';
import { issuesAreOn } from '@/lib/feedback';
import { ARROW, ROW } from './rows';
import { SupportBody } from './SupportBody';
import { YourDataCard } from './YourDataCard';

export const metadata: Metadata = {
  title: 'Support',
  description: `Get help with ${BRAND_NAME}, report a problem, or request account deletion.`,
};

/**
 * A row that opens in place: the arrow points down, and up while it is open (support-v3.html). It is the
 * page's own because it takes a name: rows with one name open one at a time. Swap to the kit's OpeningRow
 * once that takes one.
 */
function Opens({ name, group, children }: { name: string; group?: string; children: ReactNode }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <details name={group} className="group/open">
        <summary className={`${ROW} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          <span className="min-w-0">{name}</span>
          <ChevronDown aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className={`${ARROW} transition-transform group-open/open:rotate-180`} />
        </summary>
        <div className="pb-3 text-sub leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{children}</div>
      </details>
    </li>
  );
}

const STEPS: { name: string; more?: string }[] = [
  { name: 'Published prices and volume' },
  { name: 'Code works out every number', more: 'From those prices and volume' },
  { name: 'The AI only words the result', more: 'It never changes a score' },
];

/** Where a score comes from, in the order it happens. */
function Steps() {
  return (
    <ol className="grid gap-[12px]">
      {STEPS.map((step, place) => (
        <li key={step.name} className="flex items-center gap-[12px]">
          <NumberTile n={place + 1} />
          <span className="min-w-0">
            <span className="block text-body font-medium leading-normal text-ink">{step.name}</span>
            {step.more ? <span className="block text-xs text-ink-3">{step.more}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Goes({ href, name }: { href: string; name: string }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <Link href={href} className={`${ROW} transition hover:bg-panel`}>
        <span className="min-w-0">{name}</span>
        <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className={ARROW} />
      </Link>
    </li>
  );
}

/**
 * Support page, as support-v3.html draws it.
 *
 * Required by App Store Connect: every submission must carry a support URL, and a reviewer
 * opens it. This route did not exist until 2026-07-20 - /support returned a 307 to /welcome,
 * byte-identical to a nonsense path, so a status-code check reported it healthy while there
 * was nothing there. It stays public, and asking for account deletion stays reachable without
 * signing in: the page is built signed out, with the "Signed out?" notice (YourDataCard).
 */
export default function SupportPage() {
  return (
    <main className="min-h-screen bg-ground pt-[env(safe-area-inset-top)] text-ink">
      <BrandBar />
      {/* The page as it is built. Where feedback becomes a GitHub issue, SupportBody puts how that works first. */}
      <SupportBody
        issuesOnAtBuild={issuesAreOn()}
        questions={
          <ListCard title="Common questions">
            {/* What an account adds, as the screens that need one say it: "Alerts need an account."
                (Watchlist, Portfolio), "A free Community account adds push, Telegram..." (Solo) and
                "Trading profiles need an account" (How you trade). */}
            <Opens group="support-question" name="Do I need an account?">
              <span className="block">No. {BRAND_NAME} runs without one.</span>
              <span className="block">Creating an account adds alerts on your names, Telegram, your trading profile and syncing across devices.</span>
            </Opens>
            <Opens group="support-question" name="Where do the scores come from?">
              <Steps />
            </Opens>
            <Opens group="support-question" name="Is market data live?">
              <span className="block">Market data may be delayed depending on the source.</span>
              <span className="block">{BRAND_NAME} is a research tool, not a trading terminal.</span>
            </Opens>
            <Opens group="support-question" name="Is this financial advice?">
              <span className="block">No. {BRAND_NAME} is informational research software.</span>
              <span className="block">It does not take your personal circumstances into account, does not recommend trades, does not place orders, and is not connected to any brokerage.</span>
            </Opens>
            {/* Not drawn, kept: sign in sends a forgotten PIN here (AuthForm's How it works link). */}
            <Opens group="support-question" name="I forgot my PIN.">
              <span className="block">{BRAND_NAME} cannot reset a PIN by email yet.</span>
              <span className="block">Create a new account with another email to carry on, or ask the person who runs this {BRAND_NAME}.</span>
            </Opens>
          </ListCard>
        }
        // Delete your data switches by session; signed out, every word of the deletion card follows it.
        yourData={
          <YourDataCard>
            <Goes href="/privacy" name="Privacy policy" />
            <Goes href="/terms" name="Terms of service" />
            <Goes href="/disclaimer" name="Disclaimer" />
          </YourDataCard>
        }
      />
    </main>
  );
}
