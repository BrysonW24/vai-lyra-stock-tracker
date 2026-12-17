import Link from 'next/link';
import type { Metadata } from 'next';
import { LegalFrame, LegalSection } from '@/components/legal/LegalFrame';
import { BRAND_NAME } from '@/lib/brand';
import { TAP_INLINE } from '@/lib/tap';
import { LEGAL_UPDATED } from '@/app/privacy/policy-date';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: `The terms you agree to when using ${BRAND_NAME}.`,
};

const SUPPORT_EMAIL = 'support@vivacityai.com.au';


/**
 * Terms of Service.
 *
 * Created 2026-07-20 alongside /support - both routes 307'd to /welcome, identically to a
 * nonsense path, so neither existed. A finance-category app needs its no-advice position
 * stated plainly somewhere durable, not only inside marketing copy.
 */
export default function TermsPage() {

  return (
    <LegalFrame
      title="Terms of Service"
      updated={LEGAL_UPDATED}
      current="/terms"
      intro={<p>These terms apply when you use {BRAND_NAME}. By using it, you agree to them.</p>}
    >
      <LegalSection title="Not financial advice">
        <p>
          {BRAND_NAME} is informational research software. It is <strong className="text-ink">not
          financial product advice</strong> and does not take your objectives, financial situation or
          needs into account.
        </p>
        <p>
          {BRAND_NAME} does not recommend trades, does not place orders, does not hold funds, and is
          not connected to any brokerage. Any decision you make with your money is yours alone. Consider
          obtaining advice from a licensed financial adviser before acting.
        </p>
      </LegalSection>

      <LegalSection title="About the data">
        <p>
          Scores are computed from published price and volume data using standard technical indicators.
          Market data may be delayed and may contain errors or gaps from upstream providers.
        </p>
        <p>
          Past movement does not indicate future performance. A momentum score describes what prices
          have already done; it does not predict what they will do.
        </p>
      </LegalSection>

      <LegalSection title="Acceptable use">
        <p>Do not use {BRAND_NAME} to break the law, and do not attempt to disrupt, overload, scrape at
          scale, or reverse engineer the service.</p>
      </LegalSection>

      <LegalSection title="Availability">
        <p>
          {BRAND_NAME} is provided on an as-is basis. We do not guarantee uninterrupted availability,
          and features may change or be withdrawn.
        </p>
      </LegalSection>

      <LegalSection title="Liability">
        <p>
          To the extent permitted by law, we are not liable for any loss arising from your use of
          {' '}{BRAND_NAME}, including trading or investment losses. Nothing in these terms excludes any
          rights you have under the Australian Consumer Law that cannot lawfully be excluded.
        </p>
      </LegalSection>

      <LegalSection title="Changes">
        <p>
          We may update these terms. Continuing to use {BRAND_NAME} after a change means you accept the
          updated terms.
        </p>
      </LegalSection>

      <LegalSection title="Contact">
        <p>
          Questions about these terms:{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className={`text-blue-info underline underline-offset-2 transition hover:text-blue-focus ${TAP_INLINE}`}>
            {SUPPORT_EMAIL}
          </a>
        </p>
        <p className="flex gap-4 pt-1">
          <Link href="/privacy" className={`text-blue-info underline underline-offset-2 transition hover:text-blue-focus ${TAP_INLINE}`}>
            Privacy Policy
          </Link>
          <Link href="/support" className={`text-blue-info underline underline-offset-2 transition hover:text-blue-focus ${TAP_INLINE}`}>
            Support
          </Link>
        </p>
      </LegalSection>
    </LegalFrame>
  );
}
