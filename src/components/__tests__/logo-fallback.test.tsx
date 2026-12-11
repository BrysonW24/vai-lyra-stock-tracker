// @vitest-environment jsdom
/** #326 review: with an empty logo manifest no caller prints an empty <img>; a covered ticker gets its local mark. */
import { cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  cleanup();
  vi.resetModules();
  vi.doUnmock('@/lib/generated/ticker-logo-manifest.json');
});

describe('empty manifest', () => {
  it('the two landing-page callers show the letter badge, never an empty image', async () => {
    vi.doMock('@/lib/generated/ticker-logo-manifest.json', () => ({ default: {} }));
    const { ArtisticTradingView } = await import('@/components/ArtisticTradingView');
    const { PortfolioTile } = await import('@/components/FeatureTiles');
    for (const View of [ArtisticTradingView, PortfolioTile] as unknown as Array<() => ReactElement>) {
      const { container } = render(<View />);
      const imgs = [...container.querySelectorAll('img')];
      expect(imgs.filter((i) => !i.getAttribute('src'))).toEqual([]);
      expect(container.querySelector('span[title][aria-hidden="true"]')).not.toBeNull(); // the letter badge
      cleanup();
    }
  });
});

describe('covered ticker', () => {
  it('gets a non-empty local src from the manifest', async () => {
    vi.doMock('@/lib/generated/ticker-logo-manifest.json', () => ({ default: { NVDA: '/logos/NVDA.png' } }));
    const { tickerLogoUrl } = await import('@/lib/ticker-logos');
    expect(tickerLogoUrl('NVDA', 24)).toBe('/logos/NVDA.png');
    const { TickerLogo } = await import('@/components/TickerLogo');
    const { container } = render(<TickerLogo symbol="NVDA" size={24} />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/logos/NVDA.png');
  });
});
