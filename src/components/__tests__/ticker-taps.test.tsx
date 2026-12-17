// @vitest-environment jsdom
/**
 * Lyra-walk, 17 Dec (375 light): on a ticker page Save for research, Drawing tools, 1H/1D/1W/1M,
 * See the measured results and the small "where it comes from" marks were 16 to 28px high. Each is a
 * 44px tap now; the small marks keep their 16px circle inside a 44px box.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FigureSource } from '@/components/FigureSource';
import { SaveButton } from '@/components/research/SaveButton';
import { OutcomeHistoryPanel } from '@/components/tickers/OutcomeHistoryPanel';
import { TickerQuickSearch } from '@/components/TickerQuickSearch';
import { TradingViewChart } from '@/components/TradingViewChart';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }));

afterEach(cleanup);

const isTap = (el: Element | null) => expect(el?.className).toMatch(/min-h-\[44px\]|h-11/);

describe('the ticker page taps', () => {
  it('Save for research is a 44px tap', () => {
    render(<SaveButton symbol="AMD" label="AMD" score={60} price={100} />);
    isTap(screen.getByRole('button', { name: /Save for research/ }));
  });

  it('Drawing tools and every interval are 44px taps', () => {
    render(<TradingViewChart symbol="AMD" exchange="NASDAQ" />);
    isTap(screen.getByRole('button', { name: 'Drawing tools' }));
    for (const name of ['1H', '1D', '1W', '1M']) {
      const button = screen.queryByRole('button', { name });
      if (button) isTap(button);
    }
  });

  it('See the measured results is a 44px tap', () => {
    render(<OutcomeHistoryPanel signalType="oversold" signalStatus="strong_setup" />);
    isTap(screen.getByRole('link', { name: 'See the measured results' }));
  });

  it('a small source mark keeps its 16px circle inside a 44px button', () => {
    render(<FigureSource id="A01" label="the price" />);
    const button = screen.getByRole('button', { name: 'Where the price comes from' });
    expect(button.className).toContain('h-11');
    expect(button.className).toContain('w-11');
    expect(button.querySelector('span')?.className).toContain('h-4 w-4');
  });

  it('a shell search result row is a 44px tap, its name at the 12px floor', async () => {
    render(<TickerQuickSearch />);
    const box = screen.getByRole('textbox', { name: 'Search a ticker' });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'NV' } });
    const row = (await screen.findAllByRole('button')).find((b) => b.textContent?.includes('NVDA'));
    isTap(row ?? null);
    expect(row?.innerHTML).not.toMatch(/text-\[(8|9|10|11)px\]/);
  });
});
