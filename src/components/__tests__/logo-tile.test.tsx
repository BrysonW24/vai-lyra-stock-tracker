// @vitest-environment jsdom
/** The kit's logo box: a mark of Lyra's own or the letters, in a box that never changes size. */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LOGO_SIZES, LogoTile, type LogoSize } from '@/components/LogoTile';
import { BrokerSteps } from '@/components/portfolio/BrokerSteps';
import { HeadlineRow, TickerRow } from '@/components/ScreenKit';
import { MoverPair } from '@/components/ScreenKitCards';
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
    expect(box(container).dataset.letters).toBe(held.slice(0, 2));
  });

  it('shows the ticker letters, without its exchange ending, when Lyra holds no mark', () => {
    for (const [symbol, letters] of [['NWR', 'NW'], ['CBA.AX', 'CB'], ['BRK-B', 'BR'], ['wow.ax', 'WO']]) {
      const { container, unmount } = render(<LogoTile symbol={symbol} />);
      expect(container.querySelector('img')).toBeNull();
      expect(box(container).dataset.letters).toBe(letters);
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
    expect(box(container).dataset.letters).toBe('N');
  });

  it('drops a picture that fails and keeps the letters in the same box', () => {
    const { container } = render(<LogoTile symbol={held} />);
    const before = box(container).style.width;
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(box(container).dataset.letters).toBe(held.slice(0, 2));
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
      expect(box(container).dataset.letters).toBe(letters);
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

describe('the logo box in the kit', () => {
  const boxes = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('[data-logo]')];

  it('leads a company row at the row size, with the letters when Lyra holds no mark and the name on hover', () => {
    const { container } = render(<ul><TickerRow symbol="NWR" company="Northwind Robotics" value="US$84.10" /></ul>);
    const [logo] = boxes(container);
    expect(logo.dataset.logo).toBe('row');
    expect(logo.dataset.letters).toBe('NW');
    expect(logo.getAttribute('title')).toBe('Northwind Robotics');
    expect(container.querySelector('img')).toBeNull();
    // The letters are drawn, not written: the row's own words are unchanged.
    expect(logo.textContent).toBe('');
  });

  it('leads a headline about a company at the row size', () => {
    const { container } = render(<ul><HeadlineRow title="Northwind wins a contract" symbol="NWR" /></ul>);
    expect(boxes(container).map((el) => [el.dataset.logo, el.dataset.letters])).toEqual([['row', 'NW']]);
  });

  it('draws a mover at the tile size', () => {
    const mover = { symbol: 'NWR', company: 'Northwind Robotics', move: '+8.7%', tone: 'up' as const, href: '/tickers/NWR' };
    const { container } = render(<MoverPair up={[mover]} down={[]} />);
    expect(boxes(container).map((el) => el.dataset.logo)).toEqual(['tile']);
  });

  it('puts each broker beside its name on Import from a broker, as letters, with no picture', () => {
    const { container } = render(<BrokerSteps />);
    expect(boxes(container).map((el) => [el.dataset.letters, el.getAttribute('title')])).toEqual([
      ['CS', 'CommSec'],
      ['ST', 'Stake'],
      ['IB', 'Interactive Brokers'],
    ]);
    expect(container.querySelector('img')).toBeNull();
  });
});
