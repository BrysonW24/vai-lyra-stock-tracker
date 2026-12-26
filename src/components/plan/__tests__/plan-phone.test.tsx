// @vitest-environment jsdom
/**
 * The trade plan for someone new to it (rows 429 and 450): the reader's own names lead the list,
 * the trader words are explained, a missing figure says what to add, and a placeholder expected
 * return is not printed as if it were measured.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { HowLyraWorks } from '@/components/HowLyraWorks';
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
  render(<TradePlanCard symbols={names('illustrative')} defaultAccountSize={10000} baseCurrency="USD" defaultMaxPositionPct={20} hasCapitalOnFile {...props} />);
const ticker = (symbol: string) => screen.getByRole('button', { name: new RegExp('^' + symbol) });
const pick = (symbol = 'ADBE') => fireEvent.click(ticker(symbol));
const picked = () => [screen.getByRole('button', { name: /Change ticker/ }).querySelector('b')?.textContent, (screen.getByLabelText(/^Price you would buy at/) as HTMLInputElement).value];
const groupNames = () => Array.from(document.querySelectorAll('[aria-label="Your names"] button b'), (entry) => entry.textContent);
const otherNames = () => Array.from(document.querySelectorAll('[aria-label="Other names Lyra scans"] button b'), (entry) => entry.textContent);
const valueOf = (label: string) => screen.getByText(label).parentElement?.lastElementChild?.textContent;
/** As drawn: "Other names Lyra scans" is one row that opens the rest one tap deeper. */
const restRow = () => screen.getByRole('link', { name: /^Other names Lyra scans/ });
const average = () => screen.getByRole('link', { name: /^Average result per trade/ });
const stopAt = (value: string) => fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value } });

describe('the symbol list', () => {
  it('puts the names the reader holds or watches first, in an account, and the rest one tap deeper', () => {
    card({ mine: ['NVDA', 'AMD'] });
    expect(groupNames()).toEqual(['AMD', 'NVDA']);
    expect(restRow().getAttribute('href')).toBe('/plan?names=all');
    expect(restRow().textContent).toContain('1 name');
    pick('AMD');
    expect(picked()).toEqual(['AMD', '160']);
    cleanup();
    card({ mine: ['NVDA', 'AMD'], allNames: true });
    expect(groupNames()).toEqual([]);
    expect(otherNames()).toEqual(['ADBE']);
    pick('ADBE');
    expect(picked()).toEqual(['ADBE', '420']);
  });

  it('says to choose a company first, above the list, until one has been chosen', () => {
    const line = () => screen.queryByText('Choose a company first, then its plan opens.');
    for (const props of [{}, { mine: ['NVDA'] }, { mine: ['NVDA'], allNames: true }]) {
      card(props);
      expect(line()!.compareDocumentPosition(screen.getAllByRole('list')[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      cleanup();
    }
    card();
    pick('AMD');
    expect(line()).toBeNull();
    // Back at the list to change it, one is chosen already.
    fireEvent.click(screen.getByRole('button', { name: /Change ticker/ }));
    expect(ticker('ADBE')).toBeTruthy();
    expect(line()).toBeNull();
    cleanup();
    // One company opens on its own, and with none there is nothing to choose.
    card({ symbols: names('illustrative').slice(0, 1) });
    expect(line()).toBeNull();
    cleanup();
    card({ symbols: [] });
    expect(line()).toBeNull();
  });

  it('reads the reader\'s own names from this browser in Solo, and says which of them Lyra does not scan', () => {
    window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40 }]));
    window.localStorage.setItem('lyra.watchlist.items', JSON.stringify([{ symbol: 'CBA.AX' }, { symbol: 'NVDA' }]));
    card({ soloMode: true });
    expect(groupNames()).toEqual(['NVDA']);
    expect(restRow().textContent).toContain('2 names');
    expect(document.querySelector('[data-not-scanned]')?.textContent).toBe('BHP.AX, CBA.AX are not in this list: Lyra does not scan them. Type one in the box above to plan from your own entry price.');
    pick('NVDA');
    expect(picked()).toEqual(['NVDA', '200']);
    cleanup();
    card({ soloMode: true, allNames: true });
    expect(otherNames()).toEqual(['ADBE', 'AMD']);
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
  it('opens the Capital question when cash is missing, and says the account is an example', () => {
    card({ hasCapitalOnFile: false });
    pick();
    expect(screen.getByText('Add your cash to size against it.')).toBeTruthy();
    expect(screen.getByText('Lyra is using an example US$10,000.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Your money, in setup' }).getAttribute('href')).toBe('/onboarding?beat=capital&only=1');
  });

  it('explains stop, target, risk % and most in one name behind How it works', () => {
    card();
    pick();
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/account/how-it-works#plan');
    cleanup();
    render(<HowLyraWorks />);
    const words = document.getElementById('plan')?.textContent ?? '';
    for (const line of [
      'Stop is the price below your entry where the plan ends at a loss.',
      'Target is the price above it where the plan ends at a gain.',
      'At risk if the stop is hit is the share of the account you would lose.',
      'Most in one name is the most of the account one position may take.',
    ]) expect(words).toContain(line);
  });

  it('says what to add where a figure needs a stop or a target, not a dash', () => {
    card();
    pick();
    expect(picked()).toEqual(['ADBE', '420']);
    // With no stop the notice says so, and the line holds only the buy price: no side is shaded.
    expect(screen.getByText('No stop set.')).toBeTruthy();
    expect(screen.queryByText('If the stop is hit')).toBeNull();
    expect(valueOf('Reward to risk')).toBe('Add a stop and a target');
    expect(screen.getByRole('img', { name: /^Buy US\$420\.00\./ })).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '400' } });
    fireEvent.change(screen.getByLabelText(/^Hope to sell at/), { target: { value: '460' } });
    // The loss is on the line's red side, and in More with its share of the account.
    expect(screen.getByRole('img', { name: /^Stop US\$400\.00, buy US\$420\.00, target US\$460\.00\. If the stop is hit -US\$/ })).toBeTruthy();
    expect(valueOf('If the stop is hit')).toMatch(/^-US\$[\d,.]+\d\.\d% of the account$/);
    // 4 shares, $14.74 to buy and sell: they lose $80 + $14.74 = $94.74 and make $160 - $14.74 = $145.26, which is 1.53.
    expect(valueOf('Reward to risk')).toBe('1.5 to 1');
    // A whole ratio stays whole: $204.24 - $14.74 = $189.50 on the same loss.
    fireEvent.change(screen.getByLabelText(/^Hope to sell at/), { target: { value: '471.06' } });
    expect(valueOf('Reward to risk')).toBe('2 to 1');
    // $2 more a share makes $8, less than the $14.74.
    fireEvent.change(screen.getByLabelText(/^Hope to sell at/), { target: { value: '422' } });
    expect(valueOf('Reward to risk')).toBe('Costs use up the target');
  });

  it('writes the size out in words and names the copy button for what it copies', () => {
    card();
    pick();
    // 20% of $10,000 at $420 a share: 4 whole shares, $1,680 of the account.
    expect(screen.getByText('Example size')).toBeTruthy();
    expect(screen.getByText('4 shares')).toBeTruthy();
    expect(screen.getByText('US$1,680.00 of your US$10,000')).toBeTruthy();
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
      // As drawn, the close is named once, in the source line: Friday's close, never the Sunday it was read.
      expect(line).toBe('NVDANvidiaUS$200.00');
      expect(line).not.toMatch(/Sun|stale|last close/);
      expect(screen.getByText(/^Prices: Yahoo Finance/).textContent).toMatch(/^Prices: Yahoo Finance, Fri close · /);
      expect(document.body.textContent).not.toMatch(/Sun/);
    } finally {
      vi.useRealTimers();
    }
  });

  // Lyra-ux-ui's text-size check, 21 Dec: at 320 "stale" beside the words widened the price column until the
  // company name broke mid-word. It now sits on its own line under them.
  it('puts "stale" on its own line under the price', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-21T02:00:00Z'));
    try {
      const old: PlanSymbolContext = { symbol: 'NVDA', name: 'Nvidia', close: 200, status: 'strong_setup', outcome, provenance: 'illustrative', lastUpdated: '2026-12-02T21:00:00Z', priceDay: '2026-12-02', priceFinal: true };
      card({ symbols: [old, ...names('illustrative').filter((name) => name.symbol !== 'NVDA')] });
      pick('NVDA');
      const stale = screen.getByText('stale');
      expect(stale.previousElementSibling?.textContent).toBe('last close');
    } finally {
      vi.useRealTimers();
    }
  });

  it('says the over-invested warning counts what is already held, not this plan alone', () => {
    // A $10,000 account: $1,000 cash and $9,000 already held.
    card({ heldValue: 9000 });
    pick();
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '380' } });
    // 2 shares at $420 is 8.4% of $10,000; with $9,000 already held the book passes 80%.
    expect(screen.getByText('Over 80% invested, counting what you hold')).toBeTruthy();
    // The ruling is applied here: the reader's own holdings, never #1300's interim "your practice account".
    expect(screen.queryByText(/practice account|Most of your account/)).toBeNull();
  });

  it('says the over-invested warning counts what you hold in Solo', () => {
    window.localStorage.setItem('lyra.onboarding.summary', JSON.stringify({ onboarded: true, tradedBefore: 'no', portfolioCount: 1, watchlistCount: 0, capital: { cashAvailable: 1000, baseCurrency: 'USD', maxPositionSizePct: 20 } }));
    // $1,000 cash and 45 NVDA at its $200 close, $9,000 held in this browser: a $10,000 account.
    window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'NVDA', quantity: 45, averageBuyPrice: 180 }]));
    card({ soloMode: true });
    // NVDA is held, so it leads the list; ADBE is reached by typing it.
    fireEvent.change(screen.getByLabelText('Ticker or company'), { target: { value: 'adbe' } });
    pick();
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '380' } });
    expect(screen.getByText('Over 80% invested, counting what you hold')).toBeTruthy();
    expect(screen.queryByText(/practice account/)).toBeNull();
  });
});

// 20 Dec ruling: the account is the whole account, cash plus holdings; the example counts only this plan.
describe('the account size', () => {
  const summary = (capital: Record<string, unknown>) =>
    window.localStorage.setItem('lyra.onboarding.summary', JSON.stringify({ onboarded: true, tradedBefore: 'yes', portfolioCount: 1, watchlistCount: 0, capital }));
  const limits = () => screen.getByRole('button', { name: /^Your limits/ }).textContent ?? '';
  // NVDA is held, so it leads the list; ADBE is reached by typing it.
  const typeAdbe = () => {
    fireEvent.change(screen.getByLabelText('Ticker or company'), { target: { value: 'adbe' } });
    pick('ADBE');
  };

  it('in Solo, is the cash saved here plus the holdings kept here, at the scan close', () => {
    window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 150 }]));
    summary({ cashAvailable: 1000, baseCurrency: 'USD' });
    card({ soloMode: true, hasCapitalOnFile: false, defaultAccountSize: 5000, defaultMaxPositionPct: 100 });
    typeAdbe();
    // $1,000 cash and 10 NVDA at the $200 close.
    expect(limits()).toContain('$3,000 account');
    expect(screen.queryByText('Add your cash to size against it.')).toBeNull();
    // Only the $1,000 cash buys: 2 shares at $420, never the 7 the whole account would allow.
    expect(screen.getByText('2 shares')).toBeTruthy();
  });

  it('in Solo, keeps the example and says to set the currency when cash is saved without one', () => {
    // 30 NVDA at the $200 close is $6,000, more than the $5,000 example.
    window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'NVDA', quantity: 30, averageBuyPrice: 150 }]));
    summary({ cashAvailable: 1000 });
    card({ soloMode: true, hasCapitalOnFile: false, defaultAccountSize: 5000 });
    typeAdbe();
    expect(screen.getByText('Set your currency to size against your cash.')).toBeTruthy();
    expect(limits()).toContain('$5,000 example account');
    // 20% of the $5,000 example at $420 is 2 shares: the $6,000 held here is not set against it.
    expect(screen.getByText('2 shares')).toBeTruthy();
  });

  it('says the example is an example in the account box', () => {
    card({ hasCapitalOnFile: false });
    pick();
    fireEvent.click(screen.getByRole('button', { name: /^Your limits/ }));
    expect(screen.getByLabelText(/^Account size/).getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByText('An example until your cash is in setup.')).toBeTruthy();
  });

  it('refuses an account smaller than what is already held', () => {
    card({ heldValue: 9000 });
    pick();
    fireEvent.click(screen.getByRole('button', { name: /^Your limits/ }));
    const box = screen.getByLabelText(/^Account size/);
    fireEvent.change(box, { target: { value: '8000' } });
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Enter at least US$9,000.00, what you already hold.')).toBeTruthy();
    fireEvent.change(box, { target: { value: '9000' } });
    expect(box.getAttribute('aria-invalid')).toBeNull();
  });

  // Lyra-walk, 21 Dec: $1,000 cash beside $19,000 held. The cash buys 5 NVDA; the 10% limit would allow 10.
  it('says the cash holds the size when the cash binds, not the one-name limit', () => {
    card({ defaultAccountSize: 20000, heldValue: 19000, defaultMaxPositionPct: 10 });
    pick('NVDA');
    stopAt('170');
    expect(screen.getByText('5 shares')).toBeTruthy();
    expect(screen.getByText('Held to your cash')).toBeTruthy();
    expect(screen.queryByText(/Held to your 10% limit/)).toBeNull();
  });

  it('says the cash buys less than one share when the cash leaves nothing to fit', () => {
    // $100 cash beside $19,900 held, at $200 a share.
    card({ defaultAccountSize: 20000, heldValue: 19900 });
    pick('NVDA');
    expect(screen.getByText('Your cash buys less than one share.')).toBeTruthy();
    expect(screen.getByText('Add cash, or allow part shares.')).toBeTruthy();
    expect(screen.queryByText('No whole share fits.')).toBeNull();
  });

  it('in Solo, takes $0 saved cash as no cash, as an account does', () => {
    summary({ cashAvailable: 0, baseCurrency: 'USD' });
    card({ soloMode: true, hasCapitalOnFile: false, defaultAccountSize: 5000 });
    pick();
    expect(screen.getByText('Add your cash to size against it.')).toBeTruthy();
    expect(limits()).toContain('$5,000 example account');
  });

  it('raises no invested warning against the example, where only this plan is counted', () => {
    // No stop and 100% in one name: 11 ADBE at $420 is 92% of the $5,000 example, and nothing held is counted.
    card({ hasCapitalOnFile: false, defaultAccountSize: 5000, defaultMaxPositionPct: 100 });
    pick();
    expect(screen.getByText('11 shares')).toBeTruthy();
    expect(screen.queryByText(/invested, counting/)).toBeNull();
  });

  it('says under the account box when a holding could not be valued, and counts none of them', () => {
    // An ASX holding beside US dollar cash, with no exchange rate to value it in dollars.
    window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'BHP.AX', quantity: 250, averageBuyPrice: 40 }]));
    summary({ cashAvailable: 1000, baseCurrency: 'USD' });
    card({ soloMode: true, hasCapitalOnFile: false, defaultAccountSize: 5000 });
    typeAdbe();
    expect(limits()).toContain('$1,000 account');
    fireEvent.click(screen.getByRole('button', { name: /^Your limits/ }));
    expect(screen.getByText('Your holdings are left out: one could not be valued.')).toBeTruthy();
  });
});

describe('expected return', () => {
  it('prints no figure from a placeholder basis, and points to the measured record', () => {
    card();
    pick();
    stopAt('400');
    fireEvent.click(screen.getByText('More'));
    expect(average().textContent).toBe('Average result per tradeMeasured from past signalsNot measured yet');
    expect(document.body.textContent).not.toMatch(/% gross/);
    expect(average().getAttribute('href')).toBe('/track-record');
  });

  it('still prints it when the basis is measured', () => {
    card({ symbols: names('measured') });
    pick();
    stopAt('400');
    fireEvent.click(screen.getByText('More'));
    expect(average().textContent).toMatch(/% gross · .*% net$/);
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
    // As drawn at 375: the entry and the account across the screen; stop and target, and the two
    // limits, side by side from 360px (one column below it).
    const across = [/^Price you would buy at$/, /^Account size$/];
    const pairs = [/Get out at \(stop\)/, /Hope to sell at/, /At risk if the stop is hit \(%\)/, /Most in one name \(%\)/];
    for (const label of [...across, ...pairs]) {
      const input = screen.getByLabelText(label);
      expect(input.closest('.grid')?.className).toContain('grid-cols-1');
      expect(input.className).toContain('h-11');
    }
    for (const label of across) expect(screen.getByLabelText(label).closest('.grid')?.className).not.toContain('grid-cols-2');
    for (const label of pairs) expect(screen.getByLabelText(label).closest('.grid')?.className).toContain('min-[360px]:grid-cols-2');
    expect(screen.getByText('4 shares')).toBeTruthy();
    expect(screen.getByText('US$1,680.00 of your US$10,000')).toBeTruthy();
    expect(screen.getByText('Example size')).toBeTruthy();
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
