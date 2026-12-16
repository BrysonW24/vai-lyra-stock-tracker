import { TAP_INLINE } from '@/lib/tap';
import Link from 'next/link';
import type { Metadata } from 'next';
import { Check, ShieldCheck, X } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { SubscribeForm } from '@/components/subscribe/SubscribeForm';
import { BRAND_NAME } from '@/lib/brand';
import { BRIEFING_NOT_YET, subscriberBriefingIsOn } from '@/lib/briefing-schedule';
import { subscribeAvailability } from '@/lib/subscribe-server';
import { SUBSCRIBE_DARK_CSS } from './subscribe-theme';

export const metadata: Metadata = {
  title: 'The evening AI briefing',
  description: 'What moved in AI for investors, checked against the original sources, on Telegram or by email.',
};

export const dynamic = 'force-dynamic';

interface SubscribePageProps {
  searchParams: Promise<{ confirmed?: string; unsubscribed?: string }>;
}

/**
 * The front door for people who do not want the app: one URL, three questions, Telegram or email.
 * Public (middleware allows /subscribe). A light brand surface that follows dark mode (row 619). The confirmation and
 * unsubscribe links land back here with a one-line result.
 */
export default async function SubscribePage({ searchParams }: SubscribePageProps) {
  const { confirmed, unsubscribed } = await searchParams;
  const availability = subscribeAvailability();
  const live = subscriberBriefingIsOn();
  const banner =
    confirmed === '1'
      ? { ok: true, text: live ? 'Confirmed - the briefing starts on the next weekday evening. Every email carries an unsubscribe link.' : `Confirmed. ${BRIEFING_NOT_YET} Every email carries an unsubscribe link.` }
      : confirmed === '0'
        ? { ok: false, text: 'That confirmation link did not work - it may have expired or already been used. Subscribe again below.' }
        : unsubscribed === '1'
          ? { ok: true, text: 'Unsubscribed - Lyra will not email you again. Come back any time.' }
          : unsubscribed === '0'
            ? { ok: false, text: 'That unsubscribe link did not work. Reply to any briefing email and we will take you off by hand.' }
            : null;

  return (
    <main className="subscribe-page relative min-h-screen bg-ground text-ink">
      <style>{SUBSCRIBE_DARK_CSS}</style>
      <div
        className="relative mx-auto flex min-h-screen max-w-xl flex-col px-4"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 1rem)', paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}
      >
        <header className="flex items-center justify-between">
          <Link href="/welcome" className="flex items-center gap-2.5 max-md:min-h-11">
            <BrandLogo size={34} />
            <span className="text-[17px] font-semibold tracking-tight text-[#0E1E3A]">{BRAND_NAME}</span>
          </Link>
          <span className="text-xs text-[#5A6B82]">AI briefing · evenings</span>
        </header>

        <section className="py-5">
          <h1 className="text-[30px] font-bold leading-tight tracking-tight text-ink">What moved in AI</h1>
          <p className="mt-2 text-body text-ink-2">Deals, chips and data centres, checked against the original sources. {live ? 'By 8pm Sydney time.' : 'No account needed.'}</p>
          {!live && <p className="mt-4 max-w-lg text-sm font-medium text-[#0E1E3A]">{BRIEFING_NOT_YET}</p>}

          {banner && (
            <p
              className={`mt-6 flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
                banner.ok ? 'border-[#43d18b]/40 bg-[#43d18b]/10 text-[#0E1E3A]' : 'border-[#f3a33a]/50 bg-[#f3a33a]/10 text-[#8a5a10]'
              }`}
              role="status"
            >
              {banner.ok ? <Check size={16} className="mt-0.5 shrink-0 text-[#1a9b62]" /> : <X size={16} className="mt-0.5 shrink-0" />}
              {banner.text}
            </p>
          )}

          <div className="terminal-panel mt-4 rounded-panel p-4 sm:p-5">
            <SubscribeForm telegram={availability.telegram} email={availability.email} live={live} />
          </div>

          <div className="mt-4 divide-y divide-line text-sub text-ink-2">
            {[
              ['Source-checked', 'Every figure must appear on the page it was taken from, or the item is dropped before anyone sees it.'],
              ['Yours first', 'Items that touch what you hold lead; then the topics you chose; then the rest.'],
              ['Easy to leave', 'Reply STOP in Telegram, or tap the unsubscribe link in any email. Nothing to delete.'],
            ].map(([title, body]) => (
              <div key={title} className="py-3">
                <p className="font-semibold text-[#0E1E3A]">{title}</p>
                <p className="mt-1 text-xs leading-relaxed">{body}</p>
              </div>
            ))}
          </div>

          {/* Inline, not flex: a flex row would space the link and the full stop as separate items ("See the app ."). */}
          <p className="mt-6 text-xs text-[#5A6B82] max-md:text-xs">
            <ShieldCheck size={12} className="mr-1.5 inline-block align-[-2px]" />
            Research only - not financial advice. {BRAND_NAME} never trades for you. Want the full console?{' '}
            <Link href="/welcome" className={`text-[#1E63FF] hover:underline ${TAP_INLINE}`}>
              See the app
            </Link>
            .
          </p>
        </section>
      </div>
    </main>
  );
}
