/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TickerNotScanned } from '@/components/TickerNotScanned';
import { ENDED_SYMBOLS, endedListing, holdingAdvice } from '@/lib/ended-listings';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
afterEach(cleanup);
const score = () => screen.getByTestId('ticker-score').textContent;

describe('a name whose ticker ended', () => {
  it.each(ENDED_SYMBOLS)('%s: the stock page says what happened, with its source and no price', (symbol) => {
    const listing = endedListing(symbol)!;
    render(<TickerNotScanned symbol={symbol} retired examples={[]} />);
    expect(score()).toContain(listing.sentence);
    expect(score()).toContain(`No price, score or history is shown for ${symbol}.`);
    expect(within(screen.getByTestId('ticker-score')).getByRole('link', { name: new RegExp(listing.source.name) }).getAttribute('href')).toBe(listing.source.url);
    expect(screen.queryByTestId('ticker-price')).toBeNull();
  });

  it('opens the new ticker when the shares only changed letters', () => {
    render(<TickerNotScanned symbol="PSTG" retired examples={[]} />);
    expect(screen.getByRole('link', { name: 'Open P' }).getAttribute('href')).toBe('/tickers/P');
    expect(holdingAdvice(endedListing('PSTG')!)).toContain('To see its price here, add it as P and remove PSTG.');
  });

  it('offers no new ticker for a company that was bought', () => {
    render(<TickerNotScanned symbol="QRVO" retired examples={[]} />);
    expect(screen.queryByRole('link', { name: /^Open/ })).toBeNull();
    expect(holdingAdvice(endedListing('QRVO')!)).toContain("Your broker's records show what you received for it.");
  });

  it('claims nothing about a name it has not checked, or one still covered', () => {
    render(<TickerNotScanned symbol="ZZZZ" retired examples={[]} />);
    expect(score()).toContain('no longer tracked under it');
    cleanup();
    render(<TickerNotScanned symbol="QRVO" examples={[]} />);
    expect(score()).not.toContain('Skyworks');
    expect(endedListing(' qrvo ')?.symbol).toBe('QRVO');
  });
});
