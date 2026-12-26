// @vitest-environment jsdom
/**
 * Home builds its cards again when it changes between one column and two (1100px: a window made narrower, a tablet
 * turned). The pretend-money sheet opened from a card stays as the reader left it: the amount picked, what was typed,
 * and the answer to a buy already sent.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandLayout } from '@/components/CommandLayout';
import { TryWithPretendMoney } from '@/components/practice/TryWithPretendMoney';
import type { PaperTryOffer, PaperTrySize } from '@/lib/trading/paper-try';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

/** Home's own cards, so a laptop draws its two columns. */
const ON_HOME = ['book', 'needs-you', 'markets-tape', 'watching', 'telegram', 'setups', 'movers', 'news-tape', 'coming-up', 'alerts'];
const NAME = 'Try it with pretend money';
const size = (amount: number, shares: number, cost: number): PaperTrySize => ({
  amount, shares, cost, costOwn: Math.round((cost / 1.5385) * 100) / 100, currencyCost: 0, cashLeft: 10_000 - cost, accountShare: 9, mostShares: false, token: `token-${shares}`,
});
const OFFER: PaperTryOffer = {
  ok: true, id: 'intent_NWR_1798153200000', symbol: 'NWR', company: 'Northwind Robotics', price: 84.1, priceFrom: 'Yahoo Finance', currency: 'USD',
  move: { text: '+1.8% today', tone: 'up' }, reasons: [{ short: 'Volume 2.1x usual', long: 'Volume 2.1x usual on Wed 23 Dec' }],
  risk: { fact: 'Its biggest fall in the past year was 23%, July to October.', from: 'US$96.40 on 14 July to US$74.20 on 9 Oct (Yahoo).' },
  account: 'AUD', cash: 10_000, rate: { rate: 1.5385, day: '2026-12-23' }, oneCosts: 134.13, smallest: 500,
  sizes: [size(500, 3, 393.2), size(1000, 7, 911.19), size(2000, 15, 1947.3)],
};
const BOUGHT = { ok: true, order: { symbol: 'NWR', quantity: 3 }, checks: { index: 'QQQ', days: [{ days: 5, on: '2027-01-04' }] } };

let wide: boolean;
let listeners: Set<() => void>;
let answers: Array<unknown>;
let sent: Array<Record<string, unknown>>;

beforeEach(() => {
  installMemoryStorage();
  wide = true;
  listeners = new Set();
  answers = [OFFER];
  sent = [];
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      get matches() {
        return wide && query === '(min-width: 1100px)';
      },
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }),
  });
  vi.stubGlobal('fetch', vi.fn(async (_address: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body));
    const body = await answers.shift();
    return { status: 200, json: async () => body };
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, 'matchMedia');
});

const cross = (to: 'one column' | 'two columns') =>
  act(() => {
    wide = to === 'two columns';
    for (const listener of [...listeners]) listener();
  });
const inTwoColumns = () => document.querySelector('[data-home-wide]') !== null;
const press = () => screen.getByRole('button', { name: NAME });
const sheet = () => within(screen.getByRole('dialog', { name: NAME }));

/** Home on a laptop with the button in one of its cards, the sheet open and A$500 picked. */
async function openOnHome() {
  const card = <TryWithPretendMoney symbol="NWR" cameFrom="goal_card" />;
  render(<CommandLayout startWide sections={ON_HOME.map((id) => ({ id, node: id === 'setups' ? card : <p>{id}</p> }))} />);
  await waitFor(() => expect(inTwoColumns()).toBe(true));
  const button = press();
  button.focus();
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole('radio', { name: 'A$500' }));
  expect(sheet().getByRole('button', { name: 'Buy 3 with pretend money' })).toBeTruthy();
  return button;
}

describe('the pretend-money sheet, opened from a card on Home', () => {
  it('stays open with the amount and the levels when Home goes to one column and back', async () => {
    const button = await openOnHome();
    fireEvent.change(sheet().getByRole('textbox', { name: 'Stop (US$)' }), { target: { value: '77.40' } });

    for (const to of ['one column', 'two columns'] as const) {
      cross(to);
      expect(inTwoColumns()).toBe(to === 'two columns');
      expect(sheet().getByRole('radio', { name: 'A$500' }).getAttribute('aria-checked')).toBe('true');
      expect(sheet().getByRole('textbox', { name: 'Stop (US$)' })).toHaveProperty('value', '77.40');
      expect(sheet().getByRole('button', { name: 'Buy 3 with pretend money' })).toBeTruthy();
    }
    // The card itself was built again, which is what used to close it.
    expect(button.isConnected).toBe(false);
    // The price was read once: nothing was opened a second time.
    expect(sent).toEqual([{ action: 'offer', symbol: 'NWR' }]);
  });

  it('still says what was bought when Home changes while the buy is on its way', async () => {
    await openOnHome();
    let answer!: (body: unknown) => void;
    answers.push(new Promise((done) => { answer = done; }));
    fireEvent.click(sheet().getByRole('button', { name: 'Buy 3 with pretend money' }));
    cross('one column');
    await act(async () => answer(BOUGHT));
    expect(await sheet().findByText('3 NWR bought with pretend money')).toBeTruthy();
    expect(sent.filter((body) => body.action === 'buy')).toHaveLength(1);
    expect(sent[1]).toMatchObject({ idea: { cameFrom: 'goal_card' } });
  });

  it('closes when asked, and gives the keyboard to the button now in its place', async () => {
    await openOnHome();
    cross('one column');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(press());
  });

  it('gives the keyboard back to the same button when nothing changed', async () => {
    const button = await openOnHome();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(button);
  });
});
