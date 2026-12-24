// @vitest-environment jsdom
/**
 * Row 565 (V5B-089, V5B-091). At 375px tile labels were cut with an ellipsis on Strategy Lab,
 * Simulation Lab and Commodities, and chips and buttons on Economy and Comparison were 28 to 31px
 * high. The measured proof is the browser check in tests/e2e/fit-labs-and-tiles.e2e.ts; this file
 * renders the same screens and checks what each element is told to do on a phone.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommoditiesCard } from '@/components/CommoditiesCard';
import { ComparisonLab } from '@/components/comparison/ComparisonLab';
import { EconomyReport } from '@/components/economy/EconomyReport';
import { SimulationLab } from '@/components/simulation/SimulationLab';
import { StrategyLab } from '@/components/strategy/StrategyLab';
import { LogTradeForm } from '@/components/trades/LogTradeForm';
import { demoDashboardData } from '@/lib/demo-data';
import { readEconomy } from '@/lib/economy/read';
import { JUNE_2026 } from '@/lib/economy/__tests__/fixtures';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/use-solo-quotes', () => {
  const quotes = {};
  return { useSoloQuotes: () => quotes };
});

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ valid: true, price: 100 }))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
const words = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
/** Text that is cut on a phone: a bare truncate or line-clamp, not one that starts at 768px. */
const cutShort = (root: Element) =>
  [...root.querySelectorAll('*')].filter((el) => words(el) && classesOf(el).some((cls) => cls === 'truncate' || /^line-clamp-\d+$/.test(cls))).map(words);
const TARGET = ['max-md:min-h-11', 'max-md:h-11', 'min-h-11', 'min-h-[44px]', 'h-11', 'max-md:py-3.5'];
/** Buttons, links and fold headers with nothing that makes them 44px high on a phone. */
const smallTargets = (root: Element) =>
  [...root.querySelectorAll('button, a[href], summary')].filter((el) => !classesOf(el).some((cls) => TARGET.includes(cls))).map(words);

describe('tile labels on a phone', () => {
  it('Strategy Lab: no label or figure is cut, and How it has done shows no figure before one is measured', () => {
    const { container } = render(<StrategyLab signals={demoDashboardData.signals} />);
    // The kit's row can shorten only a ticker, which is a few letters beside a 36px logo.
    const tickers = demoDashboardData.signals.map((signal) => signal.symbol);
    expect(cutShort(container).filter((text) => !tickers.includes(text))).toEqual([]);
    // The illustrative tiles are gone: one row says the outcomes are not measured yet, with no number.
    const row = screen.getByText('How it has done').closest('li') as Element;
    expect(row.textContent).toContain('Not measured yet');
    expect(row.textContent).not.toMatch(/\d/);
  });

  it('Simulation Lab: no label or figure is cut, and sizing is two across under 400px', () => {
    const { container } = render(<SimulationLab portfolio={[]} signals={[]} />);
    for (const [label, value] of [
      ['Trade amount', '1000'], ['Entry price', '50'],
      ['Stop loss %', '10'], ['Target %', '20'],
    ]) {
      const input = screen.getByLabelText(label);
      fireEvent.change(input, { target: { value } });
      fireEvent.blur(input);
    }
    expect(cutShort(container)).toEqual([]);
    const sizing = screen.getByText('Target price').closest('.grid');
    expect(sizing).not.toBeNull();
    expect(classesOf(sizing!)).toEqual(expect.arrayContaining(['grid-cols-2', 'min-[400px]:grid-cols-3']));
    expect(classesOf(sizing!)).not.toContain('grid-cols-3');
  });

  it('Commodities: where a material comes from takes its own line, whole', () => {
    const { container } = render(<CommoditiesCard />);
    expect(cutShort(container)).toEqual([]);
    // The kit's row puts the origin on a line of its own under the name; nothing on it is cut at any width.
    const origins = [...container.querySelectorAll('li span')].filter((el) => el.children.length === 0 && / · /.test(el.textContent ?? ''));
    expect(origins.length).toBeGreaterThan(3);
    for (const origin of origins) {
      expect(classesOf(origin)).toContain('block');
      expect(classesOf(origin).filter((cls) => /truncate|line-clamp/.test(cls))).toEqual([]);
    }
  });
});

describe('44px targets on a phone', () => {
  // explore-comparison.html (17 Dec): the chips and metric buttons became name rows and a sortable table.
  it('Comparison: Use my portfolio, the Add and Remove words and the sortable figures', () => {
    window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify(demoDashboardData.signals.slice(0, 2).map((s) => ({ symbol: s.symbol, quantity: 1, averageBuyPrice: 10 }))));
    const { container } = render(<ComparisonLab data={demoDashboardData} />);
    fireEvent.change(screen.getByLabelText('Add a name'), { target: { value: 'A' } });
    expect(container.querySelectorAll('button').length).toBeGreaterThan(4);
    // The kit's How it works link reaches 44px by padding, with the same margin taken back so the line does not move.
    expect(smallTargets(container)).toEqual(['How it works']);
    expect(classesOf(screen.getByRole('link', { name: 'How it works' }))).toContain('py-[calc((44px-1lh)/2)]');
    // The kit field: 48px tall, its text at 16px so a phone does not zoom in.
    expect(classesOf(screen.getByLabelText('Add a name'))).toEqual(expect.arrayContaining(['h-[48px]', 'text-body']));
    expect(cutShort(container)).toEqual([]);
  });

  it('Economy: the tiles, the Chart Pack buttons and the source link, with figures or with none', () => {
    const full = render(<EconomyReport read={readEconomy(JUNE_2026)} today="2026-12-15" />);
    // Each tile is a link to its figure's own page.
    expect(full.container.querySelectorAll('a[href^="/economy/"][aria-label]').length).toBeGreaterThanOrEqual(11);
    expect(full.container.querySelectorAll('a[href]').length).toBeGreaterThanOrEqual(3);
    // The kit's source link, named How to read these here, reaches 44px by padding, with the same margin taken back, as on Comparison.
    expect(smallTargets(full.container)).toEqual(['How to read these']);
    expect(classesOf(screen.getByRole('link', { name: 'How to read these' }))).toContain('py-[calc((44px-1lh)/2)]');
    expect(cutShort(full.container)).toEqual([]);
    full.unmount();
    const none = render(<EconomyReport read={readEconomy([])} />);
    expect(none.container.querySelectorAll('a[href]').length).toBe(2);
    expect(smallTargets(none.container)).toEqual([]);
  });

  it('Log a trade: the boxes and the button stay 44px until 1280px, where the touch tab bar goes', () => {
    const { container } = render(<LogTradeForm />);
    const controls = [...container.querySelectorAll('input, select, button')];
    expect(controls.length).toBeGreaterThanOrEqual(5);
    for (const control of controls) {
      // The kit's Bought and Sold chips and its Log button (Action) use min-h-11, pinned to 44px. All other controls set the floor directly.
      const kit = control.hasAttribute('aria-pressed') || control.getAttribute('type') === 'submit';
      expect(classesOf(control)).toContain(kit ? 'min-h-11' : 'min-h-[44px]');
      expect(classesOf(control)).not.toContain('xl:min-h-0');
      expect(classesOf(control)).not.toContain('md:min-h-0');
    }
  });
});
