// @vitest-environment jsdom
/**
 * Walk rows 367 and 368. The readability floor lifts class-sized text, but an inline style or an
 * SVG attribute beats it, so those must be drawn at the minimum. Controls under 28px on a phone
 * came from bare links and from the 24px tick box floor.
 *
 * Every test here renders the component and reads the drawn nodes. The tick box size is a
 * stylesheet rule for touch screens that jsdom cannot apply, so it is measured in a real browser in
 * tests/e2e/phone-touch.e2e.ts.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/findings',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/ticker-logos', () => ({ tickerLogoSources: () => [] }));
import { CatalystCountdown } from '@/components/CatalystCountdown';
import { TickerLogo } from '@/components/TickerLogo';
import { BriefingView } from '@/components/briefing/BriefingView';
import { InvestigationGraph } from '@/components/findings/InvestigationGraph';

afterEach(cleanup);

describe('the fallback logo badge', () => {
  it.each([12, 13, 14, 16, 18, 20])('draws no letter in a %ipx badge (it would be under 11px)', (size) => {
    const { container } = render(<TickerLogo symbol="NVDA" size={size} />);
    expect(container.textContent).toBe('');
  });

  it('keeps the letter where it fits at 11px or more', () => {
    const { container } = render(<TickerLogo symbol="NVDA" size={26} />);
    expect(container.textContent).toBe('N');
    const badge = container.firstElementChild as HTMLElement;
    expect(parseFloat(badge.style.fontSize)).toBeGreaterThanOrEqual(11);
  });
});

describe('sizes the floor cannot lift', () => {
  it('draws no graph label under 11px', () => {
    const { container } = render(<InvestigationGraph />);
    const sizes = Array.from(container.querySelectorAll('svg text')).map((label) => parseFloat((label as SVGTextElement).style.fontSize));
    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes.every((size) => Number.isFinite(size))).toBe(true);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11);
  });
});

describe('bare text links on a phone', () => {
  // jsdom lays nothing out, so what can be read from the drawn link is the phone-only height it
  // carries. Its measured height is the phone walk's job (phone.e2e.ts).
  it('the "All catalysts" link carries a 28px phone height', () => {
    const { container } = render(<CatalystCountdown />);
    const links = Array.from(container.querySelectorAll('a[href="#catalyst-radar"]'));
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link.classList.contains('max-sm:min-h-[28px]')).toBe(true);
  });

  it('the "Updates" link in the briefing notice is given height on a phone', () => {
    const book = { signedIn: false, symbols: [] } as unknown as Parameters<typeof BriefingView>[0]['book'];
    const { container } = render(<BriefingView briefings={[]} source="none" book={book} />);
    const link = container.querySelector('a[href="/updates"]');
    expect(link).not.toBeNull();
    expect(link!.classList.contains('max-sm:inline-block')).toBe(true);
    expect(link!.classList.contains('max-sm:py-1')).toBe(true);
  });
});
