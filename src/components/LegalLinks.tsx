import Link from 'next/link';
import { SUPPORT_EMAIL } from '@/app/support/rows';

/**
 * Where a reader writes for help: the one support address the Support page, the Terms and feedback
 * use. Used by the footers and the Disclaimer; there is no Terms link yet.
 */
export const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}`;

/** Disclaimer and Support, for the footer of the landing page and of the app. */
export function LegalLinks({ className }: { className: string }) {
  return (
    <>
      <Link href="/disclaimer" className={className}>
        Disclaimer
      </Link>
      <a href={SUPPORT_MAILTO} className={className}>
        Support
      </a>
    </>
  );
}
