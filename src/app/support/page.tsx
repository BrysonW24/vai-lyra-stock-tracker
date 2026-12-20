import Link from 'next/link';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ChevronRight, Clock, Cpu, Mail, Plus, Search } from 'lucide-react';
import { Action, BrandBar, ICON, ListCard, PlainRow } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { BRAND_NAME } from '@/lib/brand';
import { TAP_INLINE } from '@/lib/tap';

export const metadata: Metadata = {
  title: 'Support',
  description: `Get help with ${BRAND_NAME}, report a problem, or request account deletion.`,
};

const SUPPORT_EMAIL = 'support@vivacityai.com.au';

const LINK = `text-blue-info underline underline-offset-2 transition hover:text-blue-focus ${TAP_INLINE}`;

// support.html's rows: 52px at every width (so past 44 on touch too), the name 16px semibold, the arrow
// muted. No touch class: one could only lower the row (ruling 21 Dec, as the legal pages' rows).
const ROW = 'flex min-h-[52px] items-center justify-between gap-3 text-[16px] font-semibold leading-6 text-ink';
const ARROW = 'shrink-0 text-ink-3';

/**
 * A row that opens in place, as the kit's OpeningRow draws it with chevron="right" (the arrow turns down
 * while open). It is the page's own because it takes a name: rows with one name open one at a time, as
 * support.html's note asks ("four rows that open one at a time"). Swap to OpeningRow once it takes one.
 */
function Opens({ name, second, group, children }: { name: string; second?: string; group?: string; children: ReactNode }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <details name={group} className="group/open">
        <summary className={`${ROW} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          {second ? (
            <span className="min-w-0 py-2">
              <span className="block">{name}</span>
              <span className="block text-xs font-normal leading-normal text-ink-3 group-open/open:hidden">{second}</span>
            </span>
          ) : (
            <span className="min-w-0">{name}</span>
          )}
          <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className={`${ARROW} transition-transform group-open/open:rotate-90`} />
        </summary>
        <p className="pb-3 text-sub leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{children}</p>
      </details>
    </li>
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
 * Support page, as support.html draws it.
 *
 * Required by App Store Connect: every submission must carry a support URL, and a reviewer
 * opens it. This route did not exist until 2026-07-20 - /support returned a 307 to /welcome,
 * byte-identical to a nonsense path, so a status-code check reported it healthy while there
 * was nothing there. It stays public, and asking for account deletion stays one tap away
 * without signing in ("Delete your data").
 */
export default function SupportPage() {
  return (
    <main className="min-h-screen bg-ground pt-[env(safe-area-inset-top)] text-ink">
      <BrandBar />
      <div className="mx-auto grid max-w-xl gap-[12px] px-[16px] pb-[max(24px,env(safe-area-inset-bottom))] pt-[12px]">
        {/* "We aim to": a firm reply time is not ours to promise (ruling 21 Dec). */}
        <PageHeader title="Support" sub="We aim to reply within two business days" backFallback="/welcome" />

        <Action wide href={`mailto:${SUPPORT_EMAIL}`}>
          <Mail aria-hidden size={ICON.small} strokeWidth={ICON.stroke} /> Email support
        </Action>
        {/* The address as text under the button, at every width, so it can be read and copied (ruling 21 Dec). */}
        <p className="-mt-[4px] text-center text-sub text-ink-3">{SUPPORT_EMAIL}</p>

        <ListCard title="Tell us">
          <PlainRow icon={Clock} name="What you were doing" />
          <PlainRow icon={Search} name="The ticker or screen" />
          <PlainRow icon={Cpu} name="Your device" />
          <PlainRow icon={Plus} name="A screenshot, if you have one" />
        </ListCard>

        <ListCard title="Common questions">
          {/* What an account adds, as the screens that need one say it: "Alerts need an account."
              (Watchlist, Portfolio), "A free Community account adds push, Telegram..." (Solo) and
              "Trading profiles need an account" (How you trade). */}
          <Opens group="support-question" name="Do I need an account?">
            <span className="block">No. {BRAND_NAME} runs without one.</span>
            <span className="block">Creating an account adds alerts on your names, Telegram, your trading profile and syncing across devices.</span>
          </Opens>
          <Opens group="support-question" name="Where do the scores come from?">
            <span className="block">Code works out every number from published prices and volume.</span>
            <span className="block">The AI only words the result.</span>
            <span className="block">It never changes a score.</span>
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

        <ListCard label="Your data and the legal pages">
          {/* Every word the old "Deleting your data" card said, one tap deeper, with the in-app delete first. */}
          <Opens name="Delete your data" second="Account, Data and privacy">
            <span className="block">
              Signed in, you can delete it yourself in{' '}
              <Link href="/account/data" className={LINK}>Account, Data and privacy</Link>.
            </span>
            <span className="block">
              If you have an account, email{' '}
              <a href={`mailto:${SUPPORT_EMAIL}`} className={LINK}>{SUPPORT_EMAIL}</a>{' '}
              from your registered address and we will delete it and confirm when it is done.
            </span>
            <span className="block">If you have not created an account, your data is saved on your device.</span>
            <span className="block">Removing the app removes it.</span>
            <span className="block">Some of it is sent to our server while you use the app, such as a ticker to price it.</span>
            <span className="block">
              The <Link href="/privacy" className={LINK}>privacy policy</Link> says what is sent and when.
            </span>
          </Opens>
          <Goes href="/privacy" name="Privacy policy" />
          <Goes href="/terms" name="Terms of service" />
          <Goes href="/disclaimer" name="Disclaimer" />
        </ListCard>
      </div>
    </main>
  );
}
