// @vitest-environment jsdom
/**
 * /models taps (UI uplift, 17 Dec): the walk at 375 measured fifteen controls under 44px on the
 * configure panel - "Why this model?", the three pickers, the ten theme chips and the Refine row - plus
 * the "clear" words and the picker options that show once something is chosen or opened. Each is now
 * at least 44px tall. jsdom has no layout, so the 44px is read from the classes that give it.
 * Since learn-model-lab.html the pickers are rows (52px) that open sheets, the chips and Clear sit
 * in the Theme sheet, Refine's controls in the Universe sheet, and "Why this model?" is a row on the
 * page (ModelLab.test.tsx); each still has a 44px target.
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

/** 44px or more: the kit's min-h-11, or a 52px row. */
const tall = (el: Element) =>
  expect(Array.from(el.classList).some((c) => c === 'min-h-11' || c === 'min-h-[52px]'), el.textContent ?? '').toBe(true);
const row = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name},`) });

function Panel() {
  return <ConfigurePanel config={RECOMMENDED_CONFIG} data={data} onChange={() => {}} onRun={() => {}} changing onChanging={() => {}} />;
}

describe('/models configure panel', () => {
  it('gives the five question rows and Run a 44px target', () => {
    render(<Panel />);
    for (const name of ['Model', 'Outcome', 'Theme', 'Universe', 'Data sources']) tall(row(name));
    tall(screen.getByRole('button', { name: /^Change the question/ }));
    tall(screen.getByRole('button', { name: /Run Emerging Winner/ }));
  });

  it('gives every theme chip a 44px target', () => {
    render(<Panel />);
    fireEvent.click(row('Theme'));
    const chips = within(screen.getByRole('dialog')).getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    expect(chips.length).toBeGreaterThan(0);
    chips.forEach(tall);
  });

  it('gives each option in the Model sheet, and the Universe controls, a 44px target', () => {
    render(<Panel />);
    fireEvent.click(row('Model'));
    const options = within(screen.getByRole('listbox', { name: 'Model' })).getAllByRole('option');
    expect(options.length).toBeGreaterThan(0);
    options.forEach(tall);
    // Choosing closes the sheet.
    fireEvent.click(options[0]);
    fireEvent.click(row('Universe'));
    within(screen.getByRole('listbox', { name: 'Universe' })).getAllByRole('option').forEach(tall);
    tall(screen.getByRole('button', { name: 'Market' }));
    within(screen.getByRole('group', { name: 'Market-cap band' })).getAllByRole('button').forEach(tall);
    within(screen.getByRole('group', { name: 'Focus domains' })).getAllByRole('button').forEach(tall);
  });

  it('gives Clear a 44px target once a theme is chosen', () => {
    const chosen = { ...RECOMMENDED_CONFIG, verticals: ['Quantum'] };
    render(<ConfigurePanel config={chosen} data={data} onChange={() => {}} onRun={() => {}} changing onChanging={() => {}} />);
    fireEvent.click(row('Theme'));
    const clear = screen.getByRole('button', { name: 'Clear' });
    expect(Array.from(clear.classList)).toEqual(expect.arrayContaining(['min-h-11', 'min-w-11']));
  });
});
