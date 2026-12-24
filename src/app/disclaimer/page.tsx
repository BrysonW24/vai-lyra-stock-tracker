import type { Metadata } from 'next';
import { LegalFrame, LegalSection } from '@/components/legal/LegalFrame';
import { BRAND_NAME } from '@/lib/brand';
import { SUPPORT_MAILTO } from '@/components/LegalLinks';

export const metadata: Metadata = {
  // The layout's template adds the name: "Disclaimer · Lyra", not "Disclaimer - Lyra · Lyra".
  title: 'Disclaimer',
  description: `${BRAND_NAME} is research software, not financial advice.`,
};


/**
 * Disclaimer: the repo's DISCLAIMER.md, as a page a reader can reach from the footer. Public by design
 * (middleware PUBLIC_PREFIXES): a legal notice behind a sign-in is no notice.
 */
export default function DisclaimerPage() {
  return (
    <LegalFrame
      title="Disclaimer: research, not advice"
      current="/disclaimer"
      intro={
        <p>
          {BRAND_NAME} is research and educational software. It is not financial, investment, trading, tax or legal advice, and nothing it
          produces tells you what to do with any security. Read this before you act on anything you see in the app.
        </p>
      }
    >
      <LegalSection title="What Lyra is">
        <p>A scanner that computes indicators (RSI, MACD, moving averages, volume) and a 0-100 score, and presents them clearly.</p>
        <p>A way to surface names that are worth a closer look. Lyra never tells you to buy or sell. The decision, and the risk, are always yours.</p>
      </LegalSection>

      <LegalSection title="What Lyra is not">
        <p>Not a broker or financial adviser. It does not hold funds, connect to your accounts or place trades.</p>
        <p>Not a guarantee. Markets are uncertain, past movement does not predict future returns, and any signal can be wrong.</p>
        <p>Not always live data. Some screens use sample or delayed figures, and they are labelled as such. Private, pre-IPO valuations are editorial estimates, not quotes.</p>
      </LegalSection>

      <LegalSection title="Your responsibility">
        <p>
          Do your own research. Consider your own circumstances and risk tolerance. Where appropriate, consult a licensed financial
          professional before making any investment decision. You are solely responsible for your decisions and their outcomes.
        </p>
      </LegalSection>

      <LegalSection title="No warranty, no liability">
        <p>
          This software is provided as is, without warranty of any kind. To the maximum extent permitted by law, the authors and
          contributors are not liable for any loss or damage arising from use of this software or reliance on its output.
        </p>
      </LegalSection>

      <LegalSection title="Questions">
        <p>
          <a href={SUPPORT_MAILTO} className="inline-flex min-h-[44px] items-center text-blue-info underline underline-offset-2 transition hover:text-blue-focus">
            Email support
          </a>
        </p>
      </LegalSection>
    </LegalFrame>
  );
}
