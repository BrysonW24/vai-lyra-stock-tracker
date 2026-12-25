// @vitest-environment jsdom
/**
 * The frame of Privacy, Terms and Disclaimer changes how the words are laid out, never the words. Each page hands
 * the frame its title, its date, its opening sentence and its sections; this renders those as the page file wrote
 * them and holds them against what the folded page shows. A sentence the frame added, cut, reordered or reworded
 * would fail here.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { LegalSection } from '@/components/legal/LegalFrame';
import PrivacyPage from '@/app/privacy/page';
import TermsPage from '@/app/terms/page';
import DisclaimerPage from '@/app/disclaimer/page';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));

afterEach(cleanup);

type FrameProps = { title: string; updated?: string; intro?: ReactNode; children: ReactNode };
type SectionProps = { title: string; children: ReactNode };

/** Words only: runs of space become one, so a line break in the source is not a difference. */
const words = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

/** The letters alone, for a whole page: its parts are elements side by side, with no space between them in the text. */
const letters = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, '');

/** What a piece of the page file says when drawn by itself, with no frame around it. */
function said(piece: ReactNode): string {
  const { container, unmount } = render(<div>{piece}</div>);
  const text = words(container.textContent);
  unmount();
  return text;
}

const PAGES: [string, () => ReactElement][] = [
  ['Privacy', PrivacyPage as () => ReactElement],
  ['Terms', TermsPage as () => ReactElement],
  ['Disclaimer', DisclaimerPage as () => ReactElement],
];

describe.each(PAGES)('the words of %s', (_name, Page) => {
  /** The page file's own content, before the frame lays it out. */
  const source = () => {
    const props = (Page() as ReactElement<FrameProps>).props;
    const parts = Children.toArray(props.children);
    const isSection = (child: ReactNode): child is ReactElement<SectionProps> => isValidElement(child) && child.type === LegalSection;
    return { props, parts, isSection, sections: parts.filter(isSection), closing: parts.filter((part) => !isSection(part)) };
  };

  it('every child the page hands the frame is a fold in the card, or a closing line under it that needs no press', () => {
    const { sections, closing } = source();
    const { container } = render(<Page />);
    const card = container.querySelector('section[aria-labelledby="legal-full-text"]')!;
    // The card's title, then the folds and nothing else, so the last fold is the card's last thing.
    expect(Array.from(card.children).map((child) => child.tagName)).toEqual(['H2', ...sections.map(() => 'DETAILS')]);
    expect(sections.length).toBeGreaterThan(0);
    const under = container.querySelector('[data-legal-closing]');
    expect(letters(under?.textContent)).toBe(letters(closing.map(said).join('')));
    expect(card.contains(under)).toBe(false);
    if (under) expect(card.compareDocumentPosition(under) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('each section is on the page under its own heading, in the page file\'s order, word for word', () => {
    const { sections } = source();
    const wrote = sections.map((section) => ({ heading: section.props.title, text: said(section.props.children) }));
    const { container } = render(<Page />);
    const shown = Array.from(container.querySelectorAll('details')).map((fold) => {
      const summary = fold.querySelector('summary');
      // The fold's text is everything in it but the row that opens it.
      const body = Array.from(fold.children).filter((child) => child !== summary).map((child) => child.textContent ?? '').join(' ');
      return { heading: words(summary?.textContent), text: words(body) };
    });
    expect(shown).toEqual(wrote);
    for (const section of wrote) expect(section.text.length, section.heading).toBeGreaterThan(0);
  });

  it('the whole page says the title, the date, the opening sentence, the sections and any closing line, and nothing else but its own labels', () => {
    const { props, parts, isSection } = source();
    const { container } = render(<Page />);
    const main = container.querySelector('main')!;
    // The frame's own furniture, taken off before the words are compared: the bar with the Lyra mark, Back, the
    // card's title and the card of other pages.
    for (const own of Array.from(main.querySelectorAll('header, nav, #legal-full-text, [aria-label="Back"], a[aria-label="Lyra home"]'))) own.remove();
    const expected = [
      props.title,
      props.updated ? `Last updated ${props.updated}` : '',
      props.intro ? said(props.intro) : '',
      ...parts.flatMap((part) => (isSection(part) ? [part.props.title, said(part.props.children)] : [said(part)])),
    ].join('');
    expect(letters(main.textContent)).toBe(letters(expected));
  });
});
