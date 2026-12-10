import Link from 'next/link';

/** Where a reader writes for help. Used by the footers; there is no Terms link yet. */
export const SUPPORT_EMAIL = 'research@vivacityai.com.au';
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
