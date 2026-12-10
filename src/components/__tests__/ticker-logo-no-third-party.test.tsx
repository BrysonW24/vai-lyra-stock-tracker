// @vitest-environment jsdom
/** A ticker mark never makes a third-party request from the reader's browser. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TickerLogo } from '@/components/TickerLogo';
import { allTickerSymbols } from '@/lib/ticker-logos';

afterEach(cleanup);

describe('TickerLogo', () => {
  it('renders no remote image for any covered ticker', () => {
    for (const symbol of ['AMD', 'NVDA', 'CRWD', 'ZZZZ']) {
      const { container, unmount } = render(<TickerLogo symbol={symbol} companyName={symbol} size={16} />);
      for (const img of container.querySelectorAll('img')) {
        expect(img.getAttribute('src') ?? '').not.toMatch(/^https?:/);
      }
      unmount();
    }
  });

  it('no rendered logo for any known ticker points off-site (row 608)', () => {
    const { container } = render(
      <div>
        {allTickerSymbols().map((symbol) => (
          <TickerLogo key={symbol} symbol={symbol} companyName={symbol} size={16} />
        ))}
      </div>,
    );
    const offSite = [...container.querySelectorAll('img')].map((img) => img.getAttribute('src') ?? '').filter((src) => !src.startsWith('/'));
    expect(offSite).toEqual([]);
  });
});
