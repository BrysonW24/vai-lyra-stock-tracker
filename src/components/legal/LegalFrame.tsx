import Link from 'next/link';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Children, isValidElement, type ReactNode } from 'react';
import { BrandBar } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { OpenLinkedSection } from './OpenLinkedSection';

/**
 * The plain-text page frame shared by Privacy, Terms and Disclaimer (legal-page-v3.html): the Lyra mark,
 * back and the title with its last-updated line, the full text folded by its real headings, and a card
 * of the other legal pages at the foot. Layout only: each page keeps its own words, untouched, in its
 * own file. The drawing's "In short" summary is not here: its lines are new legal words, and wait for
 * the founder's yes line by line.
 */

/** A section's anchor, from its heading: "Changes & contact" -> "changes-contact". */
export function legalSectionId(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// As legal-page.html's .rows: 52px rows at every width, the name 16px semibold (by pixels: on the 15px
// root, `text-base` paints 15px). A long heading wraps rather than losing words to an ellipsis.
const ROW = 'flex min-h-[52px] items-center justify-between gap-3 py-1.5 text-[16px] font-semibold leading-6 text-ink transition hover:bg-panel';

type SectionProps = { title: string; children: ReactNode };

/**
 * One section of a legal page, folded under its real heading: the heading is the row to press, and the
 * text opens beneath it. The browser's own fold, so it opens with no script, stays in the page for a
 * search of the page, and a link to its anchor opens it (OpenLinkedSection).
 */
export function LegalSection({ title, children }: SectionProps) {
  return (
    <details id={legalSectionId(title)} className="group scroll-mt-4 border-b border-line last:border-b-0 [overflow-wrap:anywhere]">
      <summary className={`${ROW} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
        <h2 className="min-w-0 text-[16px] font-semibold leading-6">{title}</h2>
        <ChevronDown aria-hidden size={16} strokeWidth={1.75} className="shrink-0 text-ink-3 transition group-open:rotate-180" />
      </summary>
      <div className="space-y-3 pb-4 pt-1 text-body leading-relaxed text-ink-2">{children}</div>
    </details>
  );
}

const PAGES = [
  { href: '/privacy', label: 'Privacy Policy' },
  { href: '/terms', label: 'Terms of Service' },
  { href: '/disclaimer', label: 'Disclaimer' },
  { href: '/support', label: 'Support' },
] as const;

type PageHref = (typeof PAGES)[number]['href'];

/** The card of legal pages at the foot of each: every one but this, a tap away. */
export function OtherPages({ current, className = '' }: { current: PageHref; className?: string }) {
  return (
    <nav aria-label="Other pages" className={`terminal-panel rounded-panel px-4 ${className}`}>
      <ul>
        {PAGES.filter((page) => page.href !== current).map((page) => (
          <li key={page.href} className="border-b border-line last:border-b-0">
            <Link href={page.href} className={ROW}>
              <span>{page.label}</span>
              <ChevronRight aria-hidden size={16} strokeWidth={1.75} className="shrink-0 text-ink-3" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function LegalFrame({
  title,
  updated,
  current,
  intro,
  children,
}: {
  title: string;
  /** The last-updated date from the code, when the page has one. */
  updated?: string;
  /** This page's address, left out of the card at the foot. */
  current: PageHref;
  intro?: ReactNode;
  /** The page's LegalSection elements, in order, each a fold in the card. Anything else, such as a closing line, sits under the card, always in view. */
  children: ReactNode;
}) {
  const parts = Children.toArray(children);
  const isSection = (part: ReactNode) => isValidElement(part) && part.type === LegalSection;
  const closing = parts.filter((part) => !isSection(part));

  return (
    <main className="min-h-screen bg-ground pt-[env(safe-area-inset-top)] text-ink">
      {/* The bar of every page outside the app, as Support has it: the mark and the name in plain ink. */}
      <BrandBar />
      {/* The drawing's page: 16px at the sides, 12px above and between its parts, 24px under the last.
          By pixels: on the 15px root `px-4` paints 15px, a pixel off the bar above. */}
      <div className="mx-auto max-w-xl px-[16px] pb-[max(24px,env(safe-area-inset-bottom))] pt-[12px]">
        <div className="grid gap-[12px]">
          {/* Back to the page the reader came from when it was a Lyra page, else to /welcome, as the
              drawing's builder note asks and as Support does. */}
          <PageHeader title={title} sub={updated ? `Last updated ${updated}` : undefined} backFallback="/welcome" />
          {intro ? <div className="text-body leading-relaxed text-ink-2">{intro}</div> : null}
        </div>

        {/* The drawing's "The full text" card: every real heading in its order, each one a fold. */}
        <section aria-labelledby="legal-full-text" className="terminal-panel mt-[12px] rounded-panel px-4">
          {/* The card's own title, as the drawing has it (.card>h2: 16px, 650): ListCard's title look. */}
          <h2 id="legal-full-text" className="pb-[4px] pt-[12px] text-body font-[650] text-ink">The full text</h2>
          {parts.filter(isSection)}
        </section>
        {closing.length ? <div data-legal-closing className="mt-[16px]">{closing}</div> : null}
        <OpenLinkedSection />

        <OtherPages current={current} className="mt-[12px]" />
      </div>
    </main>
  );
}
