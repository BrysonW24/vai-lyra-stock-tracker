// @vitest-environment jsdom
/** The kit's logo box: a mark of Lyra's own or the letters, in a box that never changes size. */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LOGO_SIZES, LogoTile, type LogoSize } from '@/components/LogoTile';
import manifest from '@/lib/generated/ticker-logo-manifest.json';
import { allTickerSymbols, type LogoBroker } from '@/lib/ticker-logos';

afterEach(cleanup);

const held = Object.keys(manifest as Record<string, string>)[0];
const sizes = Object.keys(LOGO_SIZES) as LogoSize[];
const brokers: LogoBroker[] = ['commsec', 'stake', 'ibkr'];
const box = (container: HTMLElement) => container.querySelector('[data-logo]') as HTMLElement;

describe('LogoTile', () => {
  it('shows the mark Lyra holds, from its own files, with the letters under it', () => {
    const { container } = render(<LogoTile symbol={held} />);
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe((manifest as Record<string, string>)[held]);
    expect(img?.getAttribute('src')).toMatch(/^\/logos\//);
    expect(box(container).textContent).toBe(held.slice(0, 2));
  });

  it('shows the ticker letters, without its exchange ending, when Lyra holds no mark', () => {
    for (const [symbol, letters] of [['NWR', 'NW'], ['CBA.AX', 'CB'], ['BRK-B', 'BR'], ['wow.ax', 'WO']]) {
      const { container, unmount } = render(<LogoTile symbol={symbol} />);
      expect(container.querySelector('img')).toBeNull();
      expect(box(container).textContent).toBe(letters);
      unmount();
    }
  });

  it('is the same box with a mark and without one, at each of the four sizes', () => {
    for (const size of sizes) {
      const withMark = render(<LogoTile symbol={held} size={size} />);
      const without = render(<LogoTile symbol="NWR" size={size} />);
      for (const el of [box(withMark.container), box(without.container)]) {
        expect(el.style.width).toBe(`${LOGO_SIZES[size]}px`);
        expect(el.style.height).toBe(`${LOGO_SIZES[size]}px`);
      }
      expect(box(withMark.container).style.borderRadius).toBe(box(without.container).style.borderRadius);
      withMark.unmount();
      without.unmount();
    }
  });

  it('has room for one letter at the small size', () => {
    const { container } = render(<LogoTile symbol="NWR" size="small" />);
    expect(box(container).textContent).toBe('N');
  });

  it('drops a picture that fails and keeps the letters in the same box', () => {
    const { container } = render(<LogoTile symbol={held} />);
    const before = box(container).style.width;
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(box(container).textContent).toBe(held.slice(0, 2));
    expect(box(container).style.width).toBe(before);
  });

  it('starts again at the new company when a row is reused after a failure', () => {
    const other = Object.keys(manifest as Record<string, string>)[1];
    const { container, rerender } = render(<LogoTile symbol={held} />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    rerender(<LogoTile symbol={other} />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe((manifest as Record<string, string>)[other]);
  });

  it('shows a broker as its letters until Lyra holds that broker\'s mark', () => {
    for (const [broker, letters] of [['commsec', 'CS'], ['stake', 'ST'], ['ibkr', 'IB']] as Array<[LogoBroker, string]>) {
      const { container, unmount } = render(<LogoTile broker={broker} />);
      expect(container.querySelector('img')).toBeNull();
      expect(box(container).textContent).toBe(letters);
      unmount();
    }
  });

  it('never points a picture at another site, for any company or broker', () => {
    const { container } = render(
      <div>
        {allTickerSymbols().map((symbol) => (
          <LogoTile key={symbol} symbol={symbol} />
        ))}
        {brokers.map((broker) => (
          <LogoTile key={broker} broker={broker} />
        ))}
      </div>,
    );
    const offSite = [...container.querySelectorAll('img')].map((img) => img.getAttribute('src') ?? '').filter((src) => !src.startsWith('/logos/'));
    expect(offSite).toEqual([]);
  });

  it('is hidden from screen readers, since the name is printed beside it', () => {
    const { container } = render(<LogoTile symbol={held} />);
    expect(box(container).getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('img')?.getAttribute('alt')).toBe('');
  });
});
