import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowLeft, ChevronDown, Mail } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { BRAND_NAME } from '@/lib/brand';
import { TAP_INLINE } from '@/lib/tap';
import { LEGAL_UPDATED } from '@/app/privacy/policy-date';

export const metadata: Metadata = {
  title: 'Support',
  description: `Get help with ${BRAND_NAME}, report a problem, or request account deletion.`,
};

const SUPPORT_EMAIL = 'support@vivacityai.com.au';

// PanelCard section (PATTERNS.md): soft glass panel, uppercase ink-title heading, ink-2 prose.
// Support wording inside is verbatim - this wrapper is presentation only.
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="terminal-panel mt-3 rounded-panel p-4 sm:p-5 [overflow-wrap:anywhere]">
      <h2 className="text-body font-semibold text-ink">{title}</h2>
      <div className="mt-2 space-y-3 text-sub leading-relaxed text-ink-2">{children}</div>
    </section>
  );
}

/**
 * Support page.
 *
 * Required by App Store Connect: every submission must carry a support URL, and a reviewer
 * opens it. This route did not exist until 2026-07-20 - /support returned a 307 to /welcome,
 * byte-identical to a nonsense path, so a status-code check reported it healthy while there
 * was nothing there.
 */
export default function SupportPage() {

  return (
    <main className="min-h-screen bg-ground text-ink">
      <div className="mx-auto max-w-2xl px-4 pb-12 pt-[max(12px,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between">
          <BrandLogo size={32} showWordmark />
          <Link href="/welcome" className="inline-flex min-h-[44px] items-center gap-1.5 px-2 text-sm text-ink-2 transition hover:text-ink">
            <ArrowLeft size={14} /> Back
          </Link>
        </div>

        <h1 className="mt-4 text-[28px] font-bold leading-tight tracking-tight text-ink">Support</h1>
        <p className="mt-1 text-xs text-ink-3">Last updated {LEGAL_UPDATED}</p>

        <p className="my-3 text-sub text-ink-2">We aim to reply within two business days.</p>
        <a href={`mailto:${SUPPORT_EMAIL}`} className="flex min-h-12 items-center justify-center gap-2 rounded-control bg-[image:var(--lyra-brand-gradient)] text-body font-semibold text-[color:var(--lyra-on-brand)]">
          <Mail aria-hidden size={20} /> Email support
        </a>

        <Section title="Reporting a problem">
          <ul className="list-disc space-y-1 pl-5">
            <li>What you were doing when it happened</li>
            <li>The ticker or screen involved, if relevant</li>
            <li>Your device and OS version</li>
            <li>A screenshot, if you have one</li>
          </ul>
        </Section>

        <Section title="Common questions">
          <details className="group border-b border-line last:border-0">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-semibold text-ink">Do I need an account?<ChevronDown aria-hidden size={18} className="shrink-0 text-ink-3 group-open:rotate-180" /></summary>
            <p className="pb-3"> No. {BRAND_NAME} runs
            without one. Creating an account only adds syncing across devices.
          </p>
          </details>
          <details className="group border-b border-line last:border-0">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-semibold text-ink">I forgot my PIN.<ChevronDown aria-hidden size={18} className="shrink-0 text-ink-3 group-open:rotate-180" /></summary>
            <p className="pb-3"> {BRAND_NAME} cannot reset a PIN by
            email yet. Create a new account with another email to carry on, or ask the person who runs
            this {BRAND_NAME}.
          </p>
          </details>
          <details className="group border-b border-line last:border-0">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-semibold text-ink">Where do the scores come from?<ChevronDown aria-hidden size={18} className="shrink-0 text-ink-3 group-open:rotate-180" /></summary>
            <p className="pb-3"> A deterministic
            engine computes every number from published price and volume data using standard technical
            indicators. The optional AI layer only phrases the result in readable language; it never
            invents or adjusts a score.
          </p>
          </details>
          <details className="group border-b border-line last:border-0">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-semibold text-ink">Is market data live?<ChevronDown aria-hidden size={18} className="shrink-0 text-ink-3 group-open:rotate-180" /></summary>
            <p className="pb-3"> Market data may be delayed
            depending on the source. {BRAND_NAME} is a research tool, not a trading terminal.
          </p>
          </details>
          <details className="group border-b border-line last:border-0">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-semibold text-ink">Is this financial advice?<ChevronDown aria-hidden size={18} className="shrink-0 text-ink-3 group-open:rotate-180" /></summary>
            <p className="pb-3"> No. {BRAND_NAME} is
            informational research software. It does not take your personal circumstances into account,
            does not recommend trades, does not place orders, and is not connected to any brokerage.
          </p>
          </details>
        </Section>

        <Section title="Deleting your data">
          <p>
            If you have not created an account, your data is saved on your device. Removing the app
            removes it. Some of it is sent to our server while you use the app, such as a ticker to
            price it. The{' '}
            <Link href="/privacy" className={`text-blue-info underline underline-offset-2 transition hover:text-blue-focus ${TAP_INLINE}`}>
              privacy policy
            </Link>{' '}
            says what is sent and when.
          </p>
          <p>
            If you have an account, email{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`} className={`text-blue-info underline underline-offset-2 transition hover:text-blue-focus ${TAP_INLINE}`}>
              {SUPPORT_EMAIL}
            </a>{' '}
            from your registered address and we will delete it and confirm when it is done.
          </p>
        </Section>

        <Section title="More">
          <p className="flex gap-4">
            <Link href="/privacy" className={`text-blue-info underline underline-offset-2 transition hover:text-blue-focus ${TAP_INLINE}`}>
              Privacy Policy
            </Link>
            <Link href="/terms" className={`text-blue-info underline underline-offset-2 transition hover:text-blue-focus ${TAP_INLINE}`}>
              Terms of Service
            </Link>
          </p>
        </Section>
      </div>
    </main>
  );
}
