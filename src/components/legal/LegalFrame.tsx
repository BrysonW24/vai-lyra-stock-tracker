import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { BrandBar, kitLabelClass } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';

/**
 * The plain-text page frame shared by Privacy, Terms and Disclaimer (legal-page.html): the Lyra mark,
 * back and the title with its last-updated line, an "On this page" list, the sections, and a card of the
 * other legal pages at the foot. Layout only: each page keeps its own words, untouched, in its own file.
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

/** One section of a legal page: its real heading in the kit's group label, and the text at 16px. */
export function LegalSection({ title, children }: SectionProps) {
  return (
    <section id={legalSectionId(title)} className="scroll-mt-4 [overflow-wrap:anywhere]">
      <h2 className={kitLabelClass}>{title}</h2>
      <div className="mt-2 space-y-3 text-body leading-relaxed text-ink-2">{children}</div>
    </section>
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
  /** The page's LegalSection elements, in order. Their headings make the "On this page" list. */
  children: ReactNode;
}) {
  const headings = Children.toArray(children)
    .filter((child): child is ReactElement<SectionProps> => isValidElement(child) && child.type === LegalSection)
    .map((child) => child.props.title);

  const contents = (
    <nav aria-label="On this page" className="terminal-panel rounded-panel px-4">
      {/* The card's own title, as the render draws it (.card>h2: 16px, 650): ListCard's title look. */}
      <h2 className="-mx-4 px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">On this page</h2>
      <ul>
        {headings.map((heading) => (
          <li key={heading} className="border-b border-line last:border-b-0">
            <a href={`#${legalSectionId(heading)}`} className={ROW}>
              <span className="min-w-0">{heading}</span>
              <ChevronRight aria-hidden size={16} strokeWidth={1.75} className="shrink-0 text-ink-3" />
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );

  return (
    <main className="min-h-screen bg-ground pt-[env(safe-area-inset-top)] text-ink">
      {/* The bar of every page outside the app, as Support has it: the mark and the name in plain ink. */}
      <BrandBar />
      {/* The drawing's page: 16px at the sides, 12px above and between its parts, 24px under the last.
          By pixels: on the 15px root `px-4` paints 15px, a pixel off the bar above. */}
      <div className="mx-auto max-w-xl px-[16px] pb-[max(24px,env(safe-area-inset-bottom))] pt-[12px] lg:grid lg:max-w-5xl lg:grid-cols-[minmax(0,36rem)_16rem] lg:justify-center lg:gap-x-10">
        <div className="grid gap-[12px] lg:col-start-1">
          {/* Back to the page the reader came from when it was a Lyra page, else to /welcome, as the
              drawing's builder note asks and as Support does. */}
          <PageHeader title={title} sub={updated ? `Last updated ${updated}` : undefined} backFallback="/welcome" />
          {intro ? <div className="text-body leading-relaxed text-ink-2">{intro}</div> : null}
        </div>

        {/* At 1280 the list sits beside the text and stays in view; on a phone it comes before the text. */}
        <aside className="mt-[12px] lg:sticky lg:top-4 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:mt-0 lg:self-start">{contents}</aside>

        <div className="mt-[12px] space-y-6 lg:col-start-1">{children}</div>

        <OtherPages current={current} className="mt-[24px] lg:col-start-1" />
      </div>
    </main>
  );
}
