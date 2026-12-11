// @vitest-environment jsdom
/** The ticker page's price tile keeps its source line and available data timestamp inside the tile (rows 517 + 521). */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TickerPriceTile } from '@/components/tickers/TickerPriceTile';

afterEach(cleanup);

const NOW = new Date('2026-12-10T20:45:00Z');

describe('the price tile carries its source and available data time', () => {
  it('tapping the info button inside the tile identifies the price source and the snapshot time', () => {
    const { container } = render(<TickerPriceTile symbol="NVDA" close={180.5} stamp="2026-12-09T21:00:00Z" now={NOW} />);
    const tile = container.firstElementChild as HTMLElement;
    fireEvent.click(screen.getByRole('button', { name: 'Where the price comes from' }));
    expect(tile.contains(screen.getByRole('note'))).toBe(true);
    expect(screen.getByRole('note').textContent).toContain('Yahoo Finance');
    expect(screen.getByRole('note').textContent).toContain('Data time.');
    expect(screen.getByRole('note').textContent).not.toContain('Read.');
  });

  it('shows the session the price is from beside the source button, in the same tile', () => {
    const { container } = render(<TickerPriceTile symbol="NVDA" close={180.5} stamp="2026-12-09T21:00:00Z" now={NOW} />);
    expect(container.textContent).toContain('as of close, Wed 9 Dec');
    expect(container.querySelector('[data-testid="price-as-of"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Where the price comes from' })).toBeTruthy();
  });

  it('says a sample price is not read from a market source', () => {
    render(<TickerPriceTile symbol="NVDA" close={180.5} stamp="2026-12-09T21:00:00Z" sample now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Where the price comes from' }));
    expect(screen.getByRole('note').textContent).toContain('Sample figure');
  });
});
