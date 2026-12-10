// @vitest-environment jsdom
/**
 * Walk rows 367 and 368. The readability floor lifts class-sized text, but an inline style or an
 * SVG attribute beats it, so those must be written at the minimum in the source. Controls under
 * 28px on a phone came from bare links and from the 24px checkbox floor.
 */
import { readFileSync } from 'node:fs';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/ticker-logos', () => ({ tickerLogoSources: () => [] }));
import { TickerLogo } from '@/components/TickerLogo';

afterEach(cleanup);
const read = (path: string) => readFileSync(path, 'utf8');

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
  it('writes no graph label under 11', () => {
    const sizes = [...read('src/components/findings/InvestigationGraph.tsx').matchAll(/fontSize: (\d+)/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11);
  });
});

describe('controls on a phone', () => {
  it('draws checkboxes and radios at 28px or more', () => {
    const css = read('src/app/globals.css');
    const block = css.match(/input\[type='checkbox'\],\s*input\[type='radio'\] \{([^}]*)\}/)![1]!;
    expect(block).toContain('min-width: 28px');
    expect(block).toContain('min-height: 28px');
  });

  it('gives the bare text links a 28px target on a phone', () => {
    expect(read('src/components/CatalystCountdown.tsx').match(/shrink-0 items-center[^"]*max-sm:min-h-\[28px\]/g)).toHaveLength(2);
    expect(read('src/components/briefing/BriefingView.tsx')).toContain('hover:underline max-sm:inline-block max-sm:py-1');
  });
});
