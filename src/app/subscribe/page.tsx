import Link from 'next/link';
import type { Metadata } from 'next';
import { BrandLogo } from '@/components/BrandLogo';
import { Action, Notice } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { SubscribeForm } from '@/components/subscribe/SubscribeForm';
import { BRAND_NAME } from '@/lib/brand';
import { BRIEFING_NOT_YET, BRIEFING_WHEN, subscriberBriefingIsOn } from '@/lib/briefing-schedule';
import { subscribeAvailability } from '@/lib/subscribe-server';

export const metadata: Metadata = {
  title: 'The evening AI briefing',
  description: 'What moved in AI for investors, checked against the original sources, on Telegram or by email.',
};

export const dynamic = 'force-dynamic';

interface SubscribePageProps {
  searchParams: Promise<{ confirmed?: string; unsubscribed?: string }>;
}

type LinkResult = { kind: 'good' | 'info' | 'caution'; headline: string; lines: string[]; again: boolean };

/**
 * What a link from an email lands on. Confirming a row that is already on lands on confirmed=1 too
 * (the confirm route treats "already" as done), so a second tap says the same "You are in."
 */
function linkResult(confirmed: string | undefined, unsubscribed: string | undefined, live: boolean): LinkResult | null {
  if (confirmed === '1') {
    return {
      kind: 'good',
      headline: 'You are in.',
      lines: [live ? `The first briefing arrives ${BRIEFING_WHEN}.` : BRIEFING_NOT_YET, 'Every email carries an unsubscribe link.'],
      again: false,
    };
  }
  if (confirmed === '0') return { kind: 'caution', headline: 'That link did not work.', lines: ['It may have expired or been used.'], again: true };
  if (unsubscribed === '1') return { kind: 'info', headline: 'Unsubscribed.', lines: ['Lyra will not email you again.', 'Come back any time.'], again: true };
  if (unsubscribed === '0') {
    return { kind: 'caution', headline: 'That link did not work.', lines: ['Reply to any briefing email and we will take you off by hand.'], again: false };
  }
  return null;
}

/**
 * The front door for people who do not want the app: one URL, three short questions, Telegram or email.
 * Public (middleware allows /subscribe). Drawn in the kit on the app's own theme, so it follows light and
 * dark like every other screen. The confirmation and unsubscribe links land back here with their result.
 */
export default async function SubscribePage({ searchParams }: SubscribePageProps) {
  const { confirmed, unsubscribed } = await searchParams;
  const availability = subscribeAvailability();
  const live = subscriberBriefingIsOn();
  const result = linkResult(confirmed, unsubscribed, live);

  return (
    <main className="min-h-[100dvh] bg-ground text-ink">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col gap-4 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <header>
          <Link href="/welcome" className="inline-flex min-h-11 items-center gap-2.5">
            <BrandLogo size={32} />
            <span className="text-body font-semibold tracking-tight text-ink">{BRAND_NAME}</span>
          </Link>
        </header>

        {result ? (
          <section className="flex flex-1 flex-col gap-4">
            <h1 className="sr-only">The evening AI briefing</h1>
            <Notice kind={result.kind} headline={result.headline} lines={result.lines} />
            <div className="mt-auto flex flex-col gap-2">
              {result.again && (
                <Action block href="/subscribe">
                  Subscribe again
                </Action>
              )}
              <Action quiet block href="/welcome">
                See the app
              </Action>
            </div>
          </section>
        ) : (
          <SubscribeForm telegram={availability.telegram} email={availability.email} live={live} />
        )}

        <p className="text-xs text-ink-3">
          <Sentences plain headline="Research only - not financial advice." lines={[`${BRAND_NAME} never trades for you.`]} />
        </p>
      </div>
    </main>
  );
}
