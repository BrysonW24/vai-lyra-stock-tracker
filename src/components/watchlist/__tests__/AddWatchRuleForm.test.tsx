// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';

const lookup = vi.hoisted(() => vi.fn());
vi.mock('@/lib/request-quote', () => ({ requestTickerLookup: lookup }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false }));
vi.mock('@/lib/account-save', () => ({ accountSave: async () => ({ json: async () => ({ ok: false, demo: true }) }) }));

beforeEach(() => {
  lookup.mockReset();
  lookup.mockResolvedValue({ ok: true, json: async () => ({ valid: true, symbol: 'NVDA', price: 100 }) });
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', { value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }, configurable: true });
});

describe('Solo ticker verification (row 449)', () => {
  it('loads a saved rule into the level field when its row is tapped', () => {
    const { container } = render(<AddWatchRuleForm />);
    fireEvent(window, new CustomEvent('lyra:watchlist-edit', { detail: { symbol: 'BHP.AX', targetBuyPrice: 50, targetSignalScore: 70, notes: 'watch' } }));
    expect((container.querySelector('input[name="symbol"]') as HTMLInputElement).value).toBe('BHP.AX');
    expect((container.querySelector('input[name="targetPrice"]') as HTMLInputElement).value).toBe('50');
    expect((container.querySelector('input[name="targetSignalScore"]') as HTMLInputElement).value).toBe('70');
  });

  it('refuses a made-up ticker without a saved message or local row', async () => {
    lookup.mockResolvedValue({ ok: true, json: async () => ({ valid: false, error: 'No dated market price found for ZZZNOTREAL.' }) });
    const { container } = render(<AddWatchRuleForm />);
    fireEvent.change(container.querySelector('input[name="symbol"]')!, { target: { value: 'ZZZNOTREAL' } });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText('This ticker was not saved.')).toBeTruthy();
    expect(screen.getByText('No dated market price found for ZZZNOTREAL.')).toBeTruthy();
    expect(window.localStorage.getItem('lyra.watchlist.items')).toBeNull();
  });

  it('keeps a valid unscored ASX ticker', async () => {
    lookup.mockResolvedValue({ ok: true, json: async () => ({ valid: true, symbol: 'BHP.AX', price: 56.1 }) });
    const { container } = render(<AddWatchRuleForm />);
    fireEvent.change(container.querySelector('input[name="symbol"]')!, { target: { value: 'BHP.AX' } });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText(/Watching BHP.AX - saved on this device/)).toBeTruthy();
    expect(window.localStorage.getItem('lyra.watchlist.items')).toContain('BHP.AX');
  });

  it('does not call an unavailable lookup a bad ticker or save it', async () => {
    lookup.mockRejectedValue(new Error('offline'));
    const { container } = render(<AddWatchRuleForm />);
    fireEvent.change(container.querySelector('input[name="symbol"]')!, { target: { value: 'BHP.AX' } });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText('Could not check this ticker right now. Try again before saving.')).toBeTruthy();
    expect(window.localStorage.getItem('lyra.watchlist.items')).toBeNull();
  });
});
afterEach(cleanup);

describe('watch rule form width', () => {
  // The two threshold fields share a row in a 360px column. An input keeps its built-in width
  // unless told otherwise, which pushed "Signal score" past the edge of the screen at 1280.
  it.each(['targetPrice', 'targetSignalScore'])('%s can shrink to its column', (name) => {
    const { container } = render(<AddWatchRuleForm />);
    const classes = container.querySelector(`input[name="${name}"]`)!.classList;
    expect(classes.contains('w-full')).toBe(true);
    expect(classes.contains('min-w-0')).toBe(true);
  });
});

describe('the form\'s More button', () => {
  // "More" is one short word: without a width it was a 31px-wide tap (Lyra-walk, 17 Dec).
  it('is a 44px tap both ways', () => {
    render(<AddWatchRuleForm />);
    const more = screen.getByRole('button', { name: 'More' });
    expect(more.className).toContain('min-h-11');
    expect(more.className).toContain('min-w-11');
  });
});

describe('the add message on Solo (row 332)', () => {
  // ADBE is a name Solo scores that the type-ahead's starter list does not carry.
  const add = async (symbol: string, scored: readonly string[] | undefined = ['NVDA', 'ADBE']) => {
    const { container } = render(<AddWatchRuleForm scored={scored} />);
    fireEvent.change(container.querySelector('input[name="symbol"]')!, { target: { name: 'symbol', value: symbol } });
    fireEvent.submit(container.querySelector('form')!);
    return container;
  };

  it('says a name outside the scan is not scored, in the message at the moment it is added', async () => {
    const container = await add('COST');
    await waitFor(() => expect(container.textContent).toContain('Watching COST - saved on this device. Not scored on Solo.'));
  });

  it.each(['NVDA', 'ADBE'])('adds nothing about scoring for %s, a name the page\'s scan scores', async (symbol) => {
    lookup.mockResolvedValue({ ok: true, json: async () => ({ valid: true, symbol, price: 100 }) });
    const container = await add(symbol);
    await waitFor(() => expect(container.textContent).toContain(`Watching ${symbol} - saved on this device`));
    expect(container.textContent).not.toContain('Not scored on Solo');
  });

  it('claims nothing about scoring when the page gave no list', async () => {
    const { container } = render(<AddWatchRuleForm />);
    fireEvent.change(container.querySelector('input[name="symbol"]')!, { target: { name: 'symbol', value: 'COST' } });
    fireEvent.submit(container.querySelector('form')!);
    await waitFor(() => expect(container.textContent).toContain('Watching COST - saved on this device'));
    expect(container.textContent).not.toContain('Not scored on Solo');
  });
});

describe('a level that would be thrown away is refused in words (V5-038)', () => {
  function fill(container: HTMLElement, values: Record<string, string>) {
    for (const [name, value] of Object.entries(values)) fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } });
  }
  it('says so for a negative price and a score of 150, and saves neither', async () => {
    const { container } = render(<AddWatchRuleForm />);
    fill(container, { symbol: 'NVDA', targetPrice: '-10', targetSignalScore: '150' });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText(/The alert price must be above 0/)).toBeTruthy();
    expect(screen.getByText(/Score must be from 1 to 100/)).toBeTruthy();
    expect(screen.queryByText(/Watching NVDA/)).toBeNull();
  });
  it('says it replaced an earlier rule for the same name', async () => {
    const store = new Map<string, string>();
    Object.defineProperty(window, 'localStorage', { value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }, configurable: true });
    const { container } = render(<AddWatchRuleForm />);
    fill(container, { symbol: 'NVDA', targetPrice: '130' });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText(/Watching NVDA - saved on this device/)).toBeTruthy();
    fill(container, { symbol: 'NVDA', targetPrice: '120' });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText(/Replaced your earlier rule for NVDA/)).toBeTruthy();
  });
});

describe('half-typed numbers are refused with the same sentence (follow-up to #369)', () => {
  it('"1e" in the price and "5." style leftovers are not read as no level', async () => {
    const { container } = render(<AddWatchRuleForm />);
    fireEvent.change(container.querySelector('input[name="symbol"]')!, { target: { value: 'NVDA' } });
    fireEvent.change(container.querySelector('input[name="targetPrice"]')!, { target: { value: '1e' } });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText('The alert price must be above 0. Leave it empty for no price level.')).toBeTruthy();
  });
});

describe('on this device a rule is saved only with plain numbers, as on an account', () => {
  async function submit(values: Record<string, string>) {
    const { container } = render(<AddWatchRuleForm />);
    for (const [name, value] of Object.entries({ symbol: 'NVDA', ...values })) fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } });
    fireEvent.submit(container.querySelector('form')!);
  }

  it.each(['1e3', '0x10'])('refuses a price of "%s" and saves nothing', async (targetPrice) => {
    await submit({ targetPrice });
    expect(await screen.findByText(`The alert price must be a plain number such as 12.50, not "${targetPrice}".`)).toBeTruthy();
    expect(window.localStorage.getItem('lyra.watchlist.items')).toBeNull();
  });

  it('refuses a score of "6e1" and saves nothing', async () => {
    await submit({ targetSignalScore: '6e1' });
    expect(await screen.findByText('Score must be a plain number such as 12.50, not "6e1".')).toBeTruthy();
    expect(window.localStorage.getItem('lyra.watchlist.items')).toBeNull();
  });

  it('still saves a plain price and score', async () => {
    await submit({ targetPrice: '12.50', targetSignalScore: '70' });
    expect(await screen.findByText(/Watching NVDA - saved on this device/)).toBeTruthy();
    const saved = JSON.parse(window.localStorage.getItem('lyra.watchlist.items')!) as Array<Record<string, unknown>>;
    expect(saved).toMatchObject([{ symbol: 'NVDA', targetBuyPrice: 12.5, targetSignalScore: 70 }]);
  });
});
