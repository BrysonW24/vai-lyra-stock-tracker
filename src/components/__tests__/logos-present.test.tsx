// @vitest-environment jsdom
/**
 * Company logos went missing twice (the second time: an empty logo list, so every row drew the
 * bare fallback). These read the real list, the real files and the real component.
 */
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TickerLogo } from '@/components/TickerLogo';
import manifest from '@/lib/generated/ticker-logo-manifest.json';
import { allTickerSymbols } from '@/lib/ticker-logos';

afterEach(cleanup);

const logos = manifest as Record<string, string>;
const usNames = allTickerSymbols().filter((symbol) => !symbol.includes('.'));
/** A mark a reader can see: a logo image, or the coloured badge that carries the ticker as its title. */
function mark(container: HTMLElement): 'logo' | 'badge' | 'nothing' {
  const el = container.firstElementChild as HTMLElement | null;
  if (!el) return 'nothing';
  const img = el.querySelector('img');
  if (img?.getAttribute('src')) return 'logo';
  return el.getAttribute('title') && el.style.backgroundColor ? 'badge' : 'nothing';
}

describe('company logos', () => {
  it('has a logo on file for the US names Lyra knows (a handful may be missing, not all)', () => {
    const without = usNames.filter((symbol) => !logos[symbol]);
    expect(usNames.length).toBeGreaterThan(50);
    expect(without.length, `no logo for: ${without.join(', ')}`).toBeLessThanOrEqual(5);
  });

  it('holds a real file for every logo it lists', () => {
    for (const [symbol, file] of Object.entries(logos)) {
      const onDisk = path.join(process.cwd(), 'public', file);
      expect(existsSync(onDisk), `${symbol}: ${file} is not in public`).toBe(true);
      expect(statSync(onDisk).size, `${symbol}: ${file} is empty`).toBeGreaterThan(100);
    }
  });

  it.each([13, 16, 18, 28])('draws the logo in a %ipx ticker row for a name that has one', (size) => {
    for (const symbol of ['NVDA', 'AAPL', 'MSFT']) {
      const { container, unmount } = render(<TickerLogo symbol={symbol} size={size} />);
      expect(mark(container), `${symbol} at ${size}px`).toBe('logo');
      expect(container.querySelector('img')!.getAttribute('src')).toBe(logos[symbol]);
      unmount();
    }
  });

  it.each([13, 16, 18, 28])('never draws nothing in a %ipx row: a name with no logo, or a logo that fails to load, gets the badge', (size) => {
    for (const symbol of ['BHP.AX', 'ZZZZ']) {
      const { container, unmount } = render(<TickerLogo symbol={symbol} size={size} />);
      expect(mark(container), `${symbol} at ${size}px`).toBe('badge');
      unmount();
    }
    const { container } = render(<TickerLogo symbol="NVDA" size={size} />);
    fireEvent.error(container.querySelector('img')!);
    expect(mark(container)).toBe('badge');
  });
});
