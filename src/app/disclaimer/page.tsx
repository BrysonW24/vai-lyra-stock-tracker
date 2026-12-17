import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowLeft } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { BRAND_NAME } from '@/lib/brand';
import { SUPPORT_MAILTO } from '@/components/LegalLinks';

export const metadata: Metadata = {
  title: `Disclaimer - ${BRAND_NAME}`,
  description: `${BRAND_NAME} is research software, not financial advice.`,
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="terminal-panel mt-3 rounded-panel p-4 sm:p-5 [overflow-wrap:anywhere]">
      <h2 className="text-body font-semibold text-ink">{title}</h2>
      <div className="mt-2 space-y-3 text-sub leading-relaxed text-ink-2">{children}</div>
    </section>
  );
}

/**
 * Disclaimer: the repo's DISCLAIMER.md, as a page a reader can reach from the footer. Public by design
 * (middleware PUBLIC_PREFIXES): a legal notice behind a sign-in is no notice.
 */
export default function DisclaimerPage() {
  return (
    <main className="min-h-screen bg-ground text-ink">
      <div className="mx-auto max-w-2xl px-4 pb-12 pt-[max(12px,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between">
          <BrandLogo size={32} showWordmark />
          <Link href="/welcome" className="inline-flex min-h-[44px] items-center gap-1.5 px-2 text-sm text-ink-2 transition hover:text-ink">
            <ArrowLeft size={14} /> Back
          </Link>
        </div>

        <h1 className="mt-4 text-[28px] font-bold leading-tight tracking-tight text-ink">Disclaimer: research, not advice</h1>
        <p className="mt-4 text-sm leading-relaxed text-ink-2">
          {BRAND_NAME} is research and educational software. It is not financial, investment, trading, tax or legal advice, and nothing it
          produces tells you what to do with any security. Read this before you act on anything you see in the app.
        </p>

        <Section title="What Lyra is">
          <p>A scanner that computes indicators (RSI, MACD, moving averages, volume) and a 0-100 score, and presents them clearly.</p>
          <p>A way to surface names that are worth a closer look. Lyra never tells you to buy or sell. The decision, and the risk, are always yours.</p>
        </Section>

        <Section title="What Lyra is not">
          <p>Not a broker or financial adviser. It does not hold funds, connect to your accounts or place trades.</p>
          <p>Not a guarantee. Markets are uncertain, past movement does not predict future returns, and any signal can be wrong.</p>
          <p>Not always live data. Some screens use sample or delayed figures, and they are labelled as such. Private, pre-IPO valuations are editorial estimates, not quotes.</p>
        </Section>

        <Section title="Your responsibility">
          <p>
            Do your own research. Consider your own circumstances and risk tolerance. Where appropriate, consult a licensed financial
            professional before making any investment decision. You are solely responsible for your decisions and their outcomes.
          </p>
        </Section>

        <Section title="No warranty, no liability">
          <p>
            This software is provided as is, without warranty of any kind. To the maximum extent permitted by law, the authors and
            contributors are not liable for any loss or damage arising from use of this software or reliance on its output.
          </p>
        </Section>

        <Section title="Questions">
          <p>
            <a href={SUPPORT_MAILTO} className="inline-flex min-h-[44px] items-center text-blue-info underline underline-offset-2 transition hover:text-blue-focus">
              Email support
            </a>
          </p>
        </Section>
      </div>
    </main>
  );
}
