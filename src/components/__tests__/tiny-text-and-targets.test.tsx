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

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/findings',
  useSearchParams: () => new URLSearchParams(),
}));
// The rest of the module stays real: the kit's LogoTile reads logoLetters from it.
vi.mock('@/lib/ticker-logos', async (original) => ({ ...(await original<typeof import('@/lib/ticker-logos')>()), tickerLogoSources: () => [] }));
import { CatalystCountdown } from '@/components/CatalystCountdown';
import { TickerLogo } from '@/components/TickerLogo';
import { BriefingView } from '@/components/briefing/BriefingView';
import { InvestigationGraph } from '@/components/findings/InvestigationGraph';

afterEach(cleanup);

describe('the fallback logo badge', () => {
  // Ruling on #433: the letter paints at half the badge, and is drawn only where that is 12px or
  // more. #415's aria-hidden badge stays exactly as it is.
  it.each([12, 13, 14, 16, 18, 20, 22])('draws no letter in a %ipx badge (it would paint under 12px), and stays hidden from screen readers', (size) => {
    const { container } = render(<TickerLogo symbol="NVDA" size={size} />);
    const badge = container.firstElementChild as HTMLElement;
    expect(container.textContent).toBe('');
    expect(badge.getAttribute('aria-hidden')).toBe('true');
    expect(badge.getAttribute('aria-label')).toBeNull();
  });

  it.each([24, 26, 40])('keeps the letter in a %ipx badge, painted at 12px or more, still hidden from screen readers', (size) => {
    const { container } = render(<TickerLogo symbol="NVDA" size={size} />);
    const badge = container.firstElementChild as HTMLElement;
    expect(container.textContent).toBe('N');
    expect(parseFloat(badge.style.fontSize)).toBeGreaterThanOrEqual(12);
    expect(badge.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('sizes the floor cannot lift', () => {
  it('draws no map label under 12px', () => {
    const { container } = render(<InvestigationGraph />);
    const sizes = Array.from(container.querySelectorAll('svg[aria-label="Map of how the names connect"] text')).map((label) => parseFloat((label as SVGTextElement).style.fontSize));
    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes.every((size) => Number.isFinite(size))).toBe(true);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
  });

  it('lays the map out for its card, so a label paints at its own size', () => {
    const fitted = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 500, height: 500, top: 0, left: 0, right: 500, bottom: 500, x: 0, y: 0, toJSON: () => ({}) });
    const { container } = render(<InvestigationGraph />);
    fitted.mockRestore();
    const svg = container.querySelector('svg[aria-label="Map of how the names connect"]')!;
    // One unit is one pixel, and nothing forces the drawing wider than its card.
    expect(Number(svg.getAttribute('viewBox')!.split(' ')[2])).toBe(500);
    expect(Array.from(svg.classList).some((name) => name.includes('min-w-'))).toBe(false);
    expect(svg.classList.contains('w-full')).toBe(true);
    expect(svg.parentElement!.classList.contains('overflow-x-auto')).toBe(false);
  });
});

describe('bare text links on a phone', () => {
  // jsdom lays nothing out, so what can be read from the drawn link is the phone-only height it
  // carries. Its measured height is the phone walk's job (phone.e2e.ts).
  it('the countdown\'s calendar link carries a 44px height', () => {
    const { container } = render(<CatalystCountdown />);
    const links = Array.from(container.querySelectorAll('a[href="/calendar"]'));
    expect(links.length).toBeGreaterThan(0);
    // Train 28 made the old "All catalysts" link 44px tall on a phone; the header arrow that replaced it keeps that.
    for (const link of links) expect(link.classList.contains('min-h-11')).toBe(true);
  });

  it('the way to Updates under the briefing notice is the kit\'s button, 44px on a phone', () => {
    const book = { signedIn: false, symbols: [] } as unknown as Parameters<typeof BriefingView>[0]['book'];
    const { container } = render(<BriefingView briefings={[]} source="none" book={book} />);
    const link = container.querySelector('a[href="/updates"]');
    expect(link).not.toBeNull();
    expect(link!.textContent).toBe('Read Updates instead');
    expect(link!.classList.contains('min-h-11')).toBe(true);
  });
});
