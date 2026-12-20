// @vitest-environment jsdom
/**
 * The trade plan for someone new to it (rows 429 and 450): the reader's own names lead the list,
 * the trader words are explained, a missing figure says what to add, and a placeholder expected
 * return is not printed as if it were measured.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 200 }))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const outcome = { winRatePct: 55, avgWinPct: 9, avgLossPct: 5 };
const names = (provenance: 'illustrative' | 'measured'): PlanSymbolContext[] => [
  { symbol: 'ADBE', name: 'Adobe', close: 420, status: 'watchlist_setup', outcome, provenance },
  { symbol: 'AMD', name: 'Advanced Micro Devices', close: 160, status: 'strong_setup', outcome, provenance },
  { symbol: 'NVDA', name: 'Nvidia', close: 200, status: 'strong_setup', outcome, provenance },
];
const card = (props: Partial<Parameters<typeof TradePlanCard>[0]> = {}) =>
  render(<TradePlanCard symbols={names('illustrative')} defaultAccountSize={10000} baseCurrency="USD" defaultMaxPositionPct={20} crossCurrencyDefault={false} hasCapitalOnFile {...props} />);
const ticker = (symbol: string) => screen.getByRole('button', { name: new RegExp('^' + symbol) });
const pick = (symbol = 'ADBE') => fireEvent.click(ticker(symbol));
const picked = () => [screen.getByRole('button', { name: /Change ticker/ }).querySelector('b')?.textContent, (screen.getByLabelText(/^Price you would buy at/) as HTMLInputElement).value];
const groupNames = () => Array.from(document.querySelectorAll('[aria-label="Your names"] button b'), (entry) => entry.textContent);
const otherNames = () => Array.from(document.querySelectorAll('[aria-label="Other names Lyra scans"] button b'), (entry) => entry.textContent);
const valueOf = (label: string) => screen.getByText(label).parentElement?.lastElementChild?.textContent;

describe('the symbol list', () => {
  it('puts the names the reader holds or watches first, in an account', () => {
    card({ mine: ['NVDA', 'AMD'] });
    expect(groupNames()).toEqual(['AMD', 'NVDA']);
    expect(otherNames()).toEqual(['ADBE']);
    pick('AMD');
    expect(picked()).toEqual(['AMD', '160']);
  });

  it('reads the reader\'s own names from this browser in Solo, and says which of them Lyra does not scan', () => {
    window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40 }]));
    window.localStorage.setItem('lyra.watchlist.items', JSON.stringify([{ symbol: 'CBA.AX' }, { symbol: 'NVDA' }]));
    card({ soloMode: true });
    expect(groupNames()).toEqual(['NVDA']);
    expect(otherNames()).toEqual(['ADBE', 'AMD']);
    expect(document.querySelector('[data-not-scanned]')?.textContent).toBe('BHP.AX, CBA.AX are not in this list: Lyra does not scan them. Type one in the box above to plan from your own entry price.');
    pick('NVDA');
    expect(picked()).toEqual(['NVDA', '200']);
  });

  it('stays one plain list when the reader has no names yet', () => {
    card();
    expect(groupNames()).toEqual([]);
    expect(Array.from(document.querySelectorAll('[aria-label="Scanned names"] button b'), (entry) => entry.textContent)).toEqual(['ADBE', 'AMD', 'NVDA']);
    expect(document.querySelector('[data-not-scanned]')).toBeNull();
    pick();
    expect(picked()).toEqual(['ADBE', '420']);
  });

  it('filters by company and opens a scored symbol at the scan price', () => {
    card();
    fireEvent.change(screen.getByLabelText('Ticker or company'), { target: { value: 'micro dev' } });
    expect(screen.queryByText('NVDA')).toBeNull();
    pick('AMD');
    expect(picked()).toEqual(['AMD', '160']);
  });
});

describe('the plan, in plain words', () => {
  it('opens the Capital question when cash is missing', () => {
    card({ hasCapitalOnFile: false });
    expect(screen.getByRole('link', { name: 'guided setup' }).getAttribute('href')).toBe('/onboarding?beat=capital&only=1');
  });

  it('explains stop, target, risk % and max pos % under the boxes', () => {
    card();
    pick();
    fireEvent.click(screen.getByText('How it works'));
    expect(screen.getByText(/Stop is the price below your entry where this plan ends at a loss\. Target is the price above it where the plan ends at a gain\./)).toBeTruthy();
    expect(screen.getByText(/Risk % is the share of the account you would lose if the stop is hit\. Max pos % is the most of the account one position may take\./)).toBeTruthy();
  });

  it('says what to add where a figure needs a stop or a target, not a dash', () => {
    card();
    pick();
    expect(picked()).toEqual(['ADBE', '420']);
    expect(valueOf('If the stop is hit')).toBe('Add a stop');
    expect(valueOf('Reward to risk')).toBe('Add a stop and a target');

    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '400' } });
    fireEvent.change(screen.getByLabelText(/^Hope to sell at/), { target: { value: '460' } });
    expect(valueOf('If the stop is hit')).toMatch(/^-\$/);
    expect(valueOf('Reward to risk')).toBe('2 to 1');
  });

  it('writes the size out in words and names the copy button for what it copies', () => {
    card();
    pick();
    fireEvent.click(screen.getByText('More'));
    expect(valueOf('Size')).toMatch(/^\d+ shares? = \$[\d,.]+ \([\d.]+% of account\)$/);
    expect(screen.getByRole('button', { name: 'Copy these numbers' })).toBeTruthy();
  });
});

describe('figures that agree with the page (20 Dec walk)', () => {
  it('names only the half of reward to risk that is missing', () => {
    card();
    pick();
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '400' } });
    expect(valueOf('Reward to risk')).toBe('Add a target');
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/^Hope to sell at/), { target: { value: '460' } });
    expect(valueOf('Reward to risk')).toBe('Add a stop');
  });

  it('dates a price read on Sunday by the close it is from, Friday', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T11:24:00Z'));
    try {
      const read: PlanSymbolContext = { symbol: 'NVDA', name: 'Nvidia', close: 200, status: 'strong_setup', outcome, provenance: 'illustrative', lastUpdated: '2026-12-20T11:24:00Z', priceDay: '2026-12-18', priceFinal: true };
      card({ symbols: [read, ...names('illustrative').filter((name) => name.symbol !== 'NVDA')] });
      pick('NVDA');
      const line = screen.getByRole('button', { name: /Change ticker/ }).textContent ?? '';
      expect(line).toContain('close, Fri 18 Dec');
      expect(line).not.toMatch(/Sun|stale/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says the over-invested warning counts the practice account when signed in, not this plan alone', () => {
    card({ openPositionsValue: 9000 });
    pick();
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '380' } });
    // 2 shares at $420 is 8.4% of $10,000; with $9,000 in the practice account the book passes 80%.
    expect(screen.getByText('Over 80% invested, counting your practice account')).toBeTruthy();
    expect(screen.queryByText(/counting what you hold|Most of your account/)).toBeNull();
  });

  it('says the over-invested warning counts what you hold in Solo', () => {
    window.localStorage.setItem('lyra.onboarding.summary', JSON.stringify({ onboarded: true, tradedBefore: false, portfolioCount: 1, watchlistCount: 0, capital: { cashAvailable: 10000, baseCurrency: 'USD', maxPositionSizePct: 20 } }));
    // 45 NVDA at its $200 close: $9,000 held in this browser.
    window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'NVDA', quantity: 45, averageBuyPrice: 180 }]));
    card({ soloMode: true });
    pick();
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '380' } });
    expect(screen.getByText('Over 80% invested, counting what you hold')).toBeTruthy();
    expect(screen.queryByText(/practice account/)).toBeNull();
  });
});

describe('expected return', () => {
  it('prints no figure from a placeholder basis, and points to the measured record', () => {
    card();
    pick();
    fireEvent.click(screen.getByText('More'));
    expect(valueOf('Average result per trade')).toBe('Not enough history yet');
    expect(document.body.textContent).not.toMatch(/% gross/);
    expect(screen.getByRole('link', { name: 'See how past signals turned out' }).getAttribute('href')).toBe('/track-record');
  });

  it('still prints it when the basis is measured', () => {
    card({ symbols: names('measured') });
    pick();
    fireEvent.click(screen.getByText('More'));
    expect(valueOf('Average result per trade')).toMatch(/% gross · .*% net$/);
  });
});

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
/** Font size in px on a phone, from the size classes an element carries. The page font is 15px. */
const SIZES: Record<string, number> = { xs: 12, sm: 13.125, base: 15, lg: 16.875, xl: 18.75, '2xl': 22.5 };
function phoneSize(el: Element): number | null {
  const classes = classesOf(el);
  const phone = classes.map((cls) => cls.match(/^max-md:text-(xs|sm|base|lg|xl|2xl)$/)).find(Boolean);
  if (phone) return SIZES[phone[1]];
  for (const cls of classes) {
    const px = cls.match(/^text-\[(\d+(?:\.\d+)?)px\]$/);
    if (px) return Number(px[1]);
    const named = cls.match(/^text-(xs|sm|base|lg|xl|2xl)$/);
    if (named) return SIZES[named[1]];
  }
  return null;
}
/** Not drawn on a phone: `hidden`, with nothing that shows it again below 768px. */
function hiddenOnPhone(el: Element): boolean {
  for (let at: Element | null = el; at; at = at.parentElement) {
    const classes = classesOf(at);
    if (classes.includes('hidden') && !classes.some((cls) => /^sm:(block|flex|grid|inline|inline-flex|inline-block|table-cell)$/.test(cls))) return true;
  }
  return false;
}
/** Every piece of text under `root` that would paint under 12px on a phone, as "words (size)". */
function textUnder12(root: Element): string[] {
  const small: string[] = [];
  for (const el of root.querySelectorAll('*')) {
    const words = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent?.trim() ?? '').join(' ').trim();
    if (!words || hiddenOnPhone(el)) continue;
    let size: number | null = null;
    for (let at: Element | null = el; at && size === null; at = at.parentElement) size = phoneSize(at);
    if (size !== null && size < 12) small.push(`${words} (${size}px)`);
  }
  return small;
}

describe('trade plan text on a phone', () => {
  it('gives each input a phone layout and plain name, and leads with the example size and cost', () => {
    card();
    pick();
    fireEvent.click(screen.getByRole('button', { name: /^Your limits/ }));
    for (const label of [
      /Price you would buy at \(USD\)/,
      /Get out at \(stop\)/,
      /Hope to sell at/,
      /Money available \(USD\)/,
      /At risk if the stop is hit \(%\)/,
      /Most in one name \(%\)/,
    ]) {
      const input = screen.getByLabelText(label);
      expect(input.closest('.grid')?.className).toContain('grid-cols-1');
      expect(input.className).toContain('h-11');
    }
    expect(screen.getByText('4 shares')).toBeTruthy();
    expect(screen.getByText('$1,680.00 of your $10,000.00')).toBeTruthy();
    expect(screen.getByText('Size')).toBeTruthy();
  });

  it('has no text under 12px, with a full plan and with a stop still to add', () => {
    const full = card({ mine: ['NVDA'] });
    pick('NVDA');
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '180' } });
    expect(textUnder12(full.container)).toEqual([]);
    // The plan does carry the small labels this is about, so an empty list is not an empty page.
    expect(full.container.querySelectorAll('[class*="text-xs"]').length).toBeGreaterThan(5);

    // Clear the stop: the "add a stop" lines and any warning chips count too.
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '' } });
    expect(textUnder12(full.container)).toEqual([]);
    full.unmount();

    // A stop above the entry brings up the error under the box and the warning chips.
    const wrong = card({ mine: ['NVDA'] });
    pick('NVDA');
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '99999' } });
    expect(textUnder12(wrong.container)).toEqual([]);
  });
});


it('keeps the typed decimal and refuses unfinished optional numbers before copying a plan', () => {
  card();
  pick();
  const stop = screen.getByLabelText(/^Get out at/) as HTMLInputElement;
  const copy = screen.getByRole('button', { name: 'Copy these numbers' }) as HTMLButtonElement;
  fireEvent.change(stop, { target: { value: '400.' } });
  expect(stop.value).toBe('400.');
  expect(stop.getAttribute('aria-invalid')).toBe('true');
  expect(copy.disabled).toBe(true);
  fireEvent.change(stop, { target: { value: '400.250' } });
  expect(stop.value).toBe('400.250');
  expect(stop.getAttribute('aria-invalid')).toBeNull();
  expect(copy.disabled).toBe(false);
});

describe('a name whose currency Lyra cannot tell', () => {
  const typeName = (name: string) => {
    const box = screen.getByPlaceholderText('Ticker or company');
    fireEvent.change(box, { target: { value: name } });
    fireEvent.keyDown(box, { key: 'Enter' });
  };

  it('is never priced as the reader\'s currency: a typed VOD.L leaves the entry blank', () => {
    card({ baseCurrency: 'USD' });
    typeName('VOD.L');
    expect((screen.getByLabelText(/^Price you would buy at/) as HTMLInputElement).value).toBe('');
  });

  it('with no saved currency, an ASX name is read as AUD and the entry says so', () => {
    card({ baseCurrency: null });
    typeName('BHP.AX');
    expect(screen.getByLabelText(/^Price you would buy at/).getAttribute('placeholder')).toContain('AUD');
  });
});
