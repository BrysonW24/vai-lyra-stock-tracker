// @vitest-environment jsdom
/**
 * Row 484 (V5B-048, V5B-050). On Solo, /settings opened on a 62-row "Ticker universe" table where 53
 * rows said "not scored", beside a card headed "Backend truth". It now opens on the names that are
 * scored, with the rest behind one fold, and says where the other settings page is. On /account the
 * name box no longer suggests the founder's own name, and the emoji hint no longer says "Tap" on a desktop.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountSettings } from '@/components/AccountSettings';
import { SettingsPanel } from '@/components/SettingsPanel';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/settings' }));

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 200 }))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const scoredSymbols = (data: DashboardData) => new Set(data.signals.filter((signal) => !signal.sample).map((signal) => signal.symbol));
const rowsIn = (el: Element) => [...el.querySelectorAll('tbody tr')];

describe('/settings on Solo', () => {
  const data = demoDashboardData;
  const scored = data.tickers.filter((ticker) => scoredSymbols(data).has(ticker.symbol));
  const rest = data.tickers.length - scored.length;

  it('opens on the scored names, headed by how many there are', () => {
    // The build under test has both kinds of name, or this test proves nothing.
    expect(scored.length).toBeGreaterThan(0);
    expect(rest).toBeGreaterThan(0);
    const { container } = render(<SettingsPanel data={data} />);
    expect(screen.getByRole('heading', { level: 2, name: `${scored.length} names scored daily in this build` }).textContent).toBe(`${scored.length} names scored daily in this build`);
    const first = container.querySelector('table') as HTMLTableElement;
    expect(first.closest('details')).toBeNull();
    expect(rowsIn(first)).toHaveLength(scored.length);
    for (const row of rowsIn(first)) expect(row.textContent).toContain('daily');
    expect(first.textContent).not.toContain('not scored');
  });

  it('sorts only the displayed scored list when asked, with the original order on first load', () => {
    const { container } = render(<SettingsPanel data={data} />);
    const first = container.querySelector('table') as HTMLTableElement;
    const symbols = () => rowsIn(first).map((row) => row.querySelector('td')?.textContent?.trim());
    expect(symbols()).toEqual(scored.map((ticker) => ticker.symbol));
    const company = within(first).getByRole('button', { name: 'Sort by Company' });
    expect(company.closest('th')?.getAttribute('aria-description')).toContain('Company name');
    fireEvent.click(company);
    expect(symbols()).toEqual([...scored].sort((a, b) => a.companyName.localeCompare(b.companyName, undefined, { numeric: true })).map((ticker) => ticker.symbol));
    expect(rowsIn(container.querySelector('details') as Element)).toHaveLength(rest);
  });

  it('keeps the names that are not scored behind one fold, shut until asked for', () => {
    const { container } = render(<SettingsPanel data={data} />);
    const folds = container.querySelectorAll('details');
    expect(folds).toHaveLength(1);
    const fold = folds[0];
    expect(fold.open).toBe(false);
    expect(fold.querySelector('summary')?.textContent?.trim()).toBe(`Show the ${rest} names not scored in this build`);
    expect((fold.querySelector('summary') as HTMLElement).className).toContain('min-h-11');
    expect(rowsIn(fold)).toHaveLength(rest);
    // No name is lost: the two lists together are the whole list.
    expect(rowsIn(container)).toHaveLength(data.tickers.length);
  });

  it('says where your data lives in plain words, and links to the other settings page', () => {
    render(<SettingsPanel data={data} />);
    expect(screen.getByRole('heading', { name: 'Where your data lives' })).toBeTruthy();
    expect(screen.queryByText('Backend truth')).toBeNull();
    expect(screen.getByRole('link', { name: 'Account settings' }).getAttribute('href')).toBe('/account');
  });

  it('says exactly what leaves this browser, in the words agreed for the founder', () => {
    render(<SettingsPanel data={data} />);
    // Matches the code: the free model sees the book only after Include my book is ticked (off by
    // default), an own key always sends it, the Full view brief posts a summary on load, and a
    // trade typed into the chat is read on the server. Push and Telegram send nothing on Solo.
    expect(
      screen.getByText(
        "This build has no database. Your holdings and watchlist are saved in this browser only. Lyra looks up prices and splits by ticker symbol. If you add the Daily brief to Home, it sends our server a short summary of your book when it opens. When you ask the AI a question, your book goes with it if you use your own key; with Lyra's free model it goes only after you tick Include my book, which is off until you do. A trade you type into the chat is sent to our server to be read.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/stay in this browser/)).toBeNull();
  });
});

describe('/settings on an account', () => {
  // Changed on purpose (row 438, V4-075, Lyra-comms): an account is headed "What Lyra scans" and its
  // list sits behind one fold, shut until asked for. It is still every name in one table.
  it('lists every name in one table, headed What Lyra scans, behind one fold', () => {
    const data: DashboardData = { ...demoDashboardData, mode: 'supabase' };
    const { container } = render(<SettingsPanel data={data} />);
    expect(screen.getByRole('heading', { level: 2, name: 'What Lyra scans' }).textContent).toBe('What Lyra scans');
    const folds = container.querySelectorAll('details');
    expect(folds).toHaveLength(1);
    expect(folds[0].open).toBe(false);
    expect(folds[0].querySelector('summary')?.textContent?.trim()).toBe(`Show all ${data.tickers.length} names`);
    expect(container.querySelectorAll('table')).toHaveLength(1);
    expect(rowsIn(container)).toHaveLength(data.tickers.length);
    expect(within(container.querySelector('thead') as HTMLElement).getByText('Scan')).toBeTruthy();
  });
});

describe('/account/profile hints', () => {
  it('suggests a neutral name and does not say "Tap"', async () => {
    render(<AccountSettings section="profile" />);
    const name = (await screen.findByLabelText('Display name')) as HTMLInputElement;
    expect(name.placeholder).toBe('e.g. Sam');
    expect(screen.getByText('Select the circle to pick any emoji from your keyboard.')).toBeTruthy();
    expect(screen.getByLabelText('Pick an emoji from your keyboard')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Bryson|Tap the circle/);
  });
});
