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
    const sections = Children.toArray(props.children).filter((child): child is ReactElement<SectionProps> => isValidElement(child) && child.type === LegalSection);
    return { props, sections };
  };

  it('every child the page hands the frame is a section, so nothing can sit outside a fold unseen', () => {
    const { props, sections } = source();
    expect(sections.length).toBeGreaterThan(0);
    expect(sections).toHaveLength(Children.toArray(props.children).length);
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

  it('the whole page says the title, the date, the opening sentence and the sections, and nothing else but its own labels', () => {
    const { props, sections } = source();
    const { container } = render(<Page />);
    const main = container.querySelector('main')!;
    // The frame's own furniture, taken off before the words are compared: the bar with the Lyra mark, Back, the
    // card's title and the card of other pages.
    for (const own of Array.from(main.querySelectorAll('header, nav, #legal-full-text, [aria-label="Back"], a[aria-label="Lyra home"]'))) own.remove();
    const expected = [
      props.title,
      props.updated ? `Last updated ${props.updated}` : '',
      props.intro ? said(props.intro) : '',
      ...sections.flatMap((section) => [section.props.title, said(section.props.children)]),
    ].filter(Boolean).join(' ');
    expect(words(main.textContent)).toBe(words(expected));
  });
});
