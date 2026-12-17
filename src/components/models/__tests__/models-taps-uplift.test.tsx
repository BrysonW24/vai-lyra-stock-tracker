// @vitest-environment jsdom
/**
 * /models taps (UI uplift, 17 Dec): the walk at 375 measured fifteen controls under 44px on the
 * configure panel - "Why this model?", the three pickers, the ten theme chips and the Refine row - plus
 * the "clear" words and the picker options that show once something is chosen or opened. Each is now
 * at least 44px tall. jsdom has no layout, so the 44px is read from the classes that give it.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigurePanel } from '@/components/models/lab/ConfigurePanel';
import { RECOMMENDED_CONFIG } from '@/lib/models/lab';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';

vi.mock('next/navigation', () => ({
  usePathname: () => '/models',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

const data = { signals: [], tickers: [], ew: DEMO_QUEUE, watchlist: [], portfolio: [], generatedFrom: 'demo' } as unknown as Parameters<
  typeof ConfigurePanel
>[0]['data'];

const tall = (el: Element) => expect(Array.from(el.classList), el.textContent ?? '').toContain('min-h-11');

function Panel() {
  return <ConfigurePanel config={RECOMMENDED_CONFIG} data={data} onChange={() => {}} onRun={() => {}} />;
}

describe('/models configure panel', () => {
  it('gives "Why this model?", the pickers and the Refine row a 44px target', () => {
    render(<Panel />);
    tall(screen.getByRole('button', { name: 'Why this model?' }));
    for (const name of ['Model', 'Outcome', 'Universe']) tall(screen.getByRole('button', { name }));
    tall(screen.getByRole('button', { name: /Refine/ }));
  });

  it('gives every theme chip a 44px target', () => {
    render(<Panel />);
    const chips = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    expect(chips.length).toBeGreaterThan(0);
    chips.forEach(tall);
  });

  it('gives each option in an open picker a 44px target', () => {
    render(<Panel />);
    fireEvent.click(screen.getByRole('button', { name: 'Model' }));
    const list = screen.getByRole('listbox');
    const options = within(list).getAllByRole('option');
    expect(options.length).toBeGreaterThan(0);
    options.forEach(tall);
  });

  it('gives "clear" a 44px target once a theme is chosen', () => {
    const chosen = { ...RECOMMENDED_CONFIG, verticals: ['Quantum'] };
    render(<ConfigurePanel config={chosen} data={data} onChange={() => {}} onRun={() => {}} />);
    const clear = screen.getAllByRole('button', { name: 'clear' })[0];
    expect(Array.from(clear.classList)).toEqual(expect.arrayContaining(['min-h-11', 'min-w-11']));
  });
});
