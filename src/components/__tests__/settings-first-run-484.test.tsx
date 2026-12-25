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
const rowsOf = (el: Element) => [...el.querySelectorAll('li[data-name]')];

describe('/settings on Solo', () => {
  const data = demoDashboardData;
  const scored = data.tickers.filter((ticker) => scoredSymbols(data).has(ticker.symbol));
  const rest = data.tickers.length - scored.length;

  // Changed on purpose (account-scan-list.html, Lyra-screens): the sortable table is rows with a count,
  // a search, a Scored / All chip and one sort menu. Every name is still reachable and keeps its state.
  it('opens on the count of scored names, then the first few rows', () => {
    expect(scored.length).toBeGreaterThan(0);
    expect(rest).toBeGreaterThan(0);
    const { container } = render(<SettingsPanel data={data} />);
    // A screen reader hears the count once: the heading does not repeat it.
    expect(screen.getByRole('heading', { level: 2, name: 'Scan list' })).toBeTruthy();
    // account-scan-list-v3.html: a bar of the two, with its key, in place of the line of words.
    expect(screen.getByRole('img', { name: `${scored.length} scored every day, ${rest} on their own pages` })).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'How they are scored' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual([`Every day ${scored.length}`, `On their own pages ${rest}`]);
    // Solo scores every listed name, so nothing on the page may say one is not (walk, 21 Dec: five of the 53 had scores).
    expect(container.textContent).not.toMatch(/not scored/i);
    expect(screen.getByRole('button', { name: 'Every day' })).toBeTruthy();
    expect(container.textContent).toContain('Solo scores the names it has daily prices for.');
    expect(container.textContent).not.toContain('Without a database');
    expect(container.querySelector('table')).toBeNull();
    const first = rowsOf(container);
    expect(first.map((row) => row.getAttribute('data-name'))).toEqual(scored.slice(0, 5).map((ticker) => ticker.symbol));
    for (const row of first) expect(row.textContent).toContain('Daily');
  });

  it('sorts the displayed list from one menu, with the original order on first load', () => {
    const { container } = render(<SettingsPanel data={data} />);
    fireEvent.click(screen.getByRole('button', { name: `Show all ${scored.length}` }));
    const symbols = () => rowsOf(container).map((row) => row.getAttribute('data-name'));
    expect(symbols()).toEqual(scored.map((ticker) => ticker.symbol));
    fireEvent.click(screen.getByRole('button', { name: 'Sort: default' }));
    fireEvent.click(screen.getByRole('button', { name: 'Company' }));
    expect(symbols()).toEqual([...scored].sort((a, b) => a.companyName.localeCompare(b.companyName, undefined, { numeric: true })).map((ticker) => ticker.symbol));
  });

  it('says the whole sort choice, both directions, and cuts off no name', () => {
    const { container } = render(<SettingsPanel data={data} />);
    for (const direction of ['A to Z', 'Z to A']) {
      fireEvent.click(screen.getByRole('button', { name: /^Sort:/ }));
      fireEvent.click(screen.getByRole('button', { name: direction }));
      fireEvent.click(screen.getByRole('button', { name: 'Company' }));
      expect(screen.getByRole('button', { name: `Sort: company, ${direction}` })).toBeTruthy();
    }
    for (const row of rowsOf(container)) expect(row.querySelector('.truncate')).toBeNull();
  });

  it('says the list did not load when nothing was scored, with another go, and no empty search', () => {
    const { container } = render(<SettingsPanel data={{ ...data, signals: [] }} />);
    expect(screen.getByText('The list did not load')).toBeTruthy();
    expect(container.textContent?.replace(/\s+/g, ' ')).toContain('Your holdings and watchlist are not affected.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByLabelText('Find a name')).toBeNull();
    expect(container.querySelector('[data-scan-summary]')).toBeNull();
  });

  it('finds a name by symbol or company, across the names scored on their own pages too', () => {
    const { container } = render(<SettingsPanel data={data} />);
    const other = data.tickers.find((ticker) => !scoredSymbols(data).has(ticker.symbol))!;
    fireEvent.change(screen.getByLabelText('Find a name'), { target: { value: other.symbol.toLowerCase() } });
    const found = rowsOf(container);
    expect(found.length).toBeGreaterThan(0);
    expect(found.some((row) => row.getAttribute('data-name') === other.symbol)).toBe(true);
  });

  it('keeps the names scored on their own pages one chip away, and none is lost', () => {
    const { container } = render(<SettingsPanel data={data} />);
    fireEvent.click(screen.getByRole('button', { name: `All ${data.tickers.length}` }));
    fireEvent.click(screen.getByRole('button', { name: `Show all ${data.tickers.length}` }));
    const rows = rowsOf(container);
    expect(rows).toHaveLength(data.tickers.length);
    expect(rows.filter((row) => row.querySelector('[data-status]')?.textContent === 'On its page')).toHaveLength(rest);
  });

  it('says where your data lives in plain words, and links to the other settings page', () => {
    render(<SettingsPanel data={data} />);
    expect(screen.queryByText(/This build has no database/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Where your data lives' }));
    expect(screen.getByRole('dialog', { name: 'Where your data lives' })).toBeTruthy();
    expect(screen.queryByText('Backend truth')).toBeNull();
    expect(screen.getByRole('link', { name: 'Account settings' }).getAttribute('href')).toBe('/account');
  });

  it('says exactly what leaves this browser, in the words agreed for the founder', () => {
    render(<SettingsPanel data={data} />);
    fireEvent.click(screen.getByRole('button', { name: 'Where your data lives' }));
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
  it('says how many names are scanned, then lists every name as a row', () => {
    const data: DashboardData = { ...demoDashboardData, mode: 'supabase' };
    const { container } = render(<SettingsPanel data={data} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Scan list' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: `Show all ${data.tickers.length}` }));
    expect(container.querySelectorAll('table')).toHaveLength(0);
    expect(rowsOf(container)).toHaveLength(data.tickers.length);
    for (const row of rowsOf(container)) expect(row.querySelector('[data-status]')?.textContent).toBe('Scanned');
  });

  it('says what the scanner works out, one tap down', () => {
    render(<SettingsPanel data={{ ...demoDashboardData, mode: 'supabase' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Where your data lives' }));
    expect(within(screen.getByRole('dialog')).getByText(/are worked out by Lyra's scanner, not on this screen\./)).toBeTruthy();
  });

  it('draws what kind of names are scanned: the four largest sectors, then Other, and never a paused name', () => {
    const sectors = ['Software', 'Software', 'Software', 'Semiconductors', 'Semiconductors', 'Energy', 'Health', 'Retail', 'Unknown', 'Software'];
    const tickers = sectors.map((sector, i) => ({ ...demoDashboardData.tickers[i]!, sector, isActive: i < 9, scanEnabled: true }));
    render(<SettingsPanel data={{ ...demoDashboardData, mode: 'supabase', tickers }} />);
    expect(screen.getByRole('img', { name: 'By sector: Software 3, Semiconductors 2, Energy 1, Health 1, Other 2' })).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Names by sector' })).getAllByRole('listitem')).toHaveLength(5);
  });

  it('draws no bar when every name is one sector', () => {
    const tickers = demoDashboardData.tickers.map((ticker) => ({ ...ticker, sector: 'Technology' }));
    render(<SettingsPanel data={{ ...demoDashboardData, mode: 'supabase', tickers }} />);
    expect(screen.queryByRole('img', { name: /^By sector/ })).toBeNull();
  });

  it('gives a search with no match a way back to the list', () => {
    const { container } = render(<SettingsPanel data={{ ...demoDashboardData, mode: 'supabase' }} />);
    fireEvent.change(screen.getByLabelText('Find a name'), { target: { value: 'zzqq' } });
    const card = screen.getByRole('region', { name: 'Names' });
    expect(within(card).getByText('No names match "zzqq".')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Clear search' }));
    expect(rowsOf(container)).toHaveLength(5);
  });
});

describe('/account/profile hints', () => {
  it('suggests a neutral name and does not say "Tap"', async () => {
    render(<AccountSettings section="profile" />);
    const name = (await screen.findByLabelText('Name')) as HTMLInputElement;
    expect(name.placeholder).toBe('e.g. Sam');
    expect(screen.getByText('Change icon')).toBeTruthy();
    expect(screen.getByLabelText('Pick an emoji from your keyboard')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Bryson|Tap the circle/);
  });
});
