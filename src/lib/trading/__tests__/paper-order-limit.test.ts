/** A pretend order over the limit for one: it is stopped with what is wrong, never with the check's passing words. */
import { expect, it, vi } from 'vitest';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ signals: [] }) }));

import { buildPaperOrderIntent } from '../order-intent-builder';
import { checkPracticeBuy, executeBotRun, simulatePaperFill } from '../paper-fills';
import type { PracticeRoom } from '../paper-money';

const order = (symbol: string, quantity: number) =>
  buildPaperOrderIntent({ userId: 'local', symbol, side: 'buy', quantity, referencePrice: 182.4, signalSnapshot: {}, evidenceRefs: [], aiExplanation: '' });
const room = (currency: 'USD' | 'AUD'): PracticeRoom => ({ equity: 200_000, cash: 200_000, held: 0, perUnit: 1, currency, accountCurrency: currency, valueKnown: true });
const checked = (symbol: string, quantity: number, currency: 'USD' | 'AUD') => {
  const intent = order(symbol, quantity);
  return checkPracticeBuy(intent, simulatePaperFill(intent, 182.4, currency), room(currency));
};

it.each([['NVDA', 'USD', 'US$'], ['BHP.AX', 'AUD', 'A$']] as const)('names both amounts for %s, in its own currency', (symbol, currency, sign) => {
  const { passed, blocking } = checked(symbol, 200, currency);
  expect(passed).toBe(false);
  expect(blocking.map(({ label, detail }) => [label, detail])).toEqual([
    ['More than one practice order can be', `It comes to ${sign}36,480.00, and the limit for one order is ${sign}25,000.00.`],
  ]);
});

it('says the same when it is checked again at the approval', async () => {
  const run = await executeBotRun(order('NVDA', 200), null);
  expect(run.status).toBe('blocked_by_risk');
  expect(run.report?.blocking.map((check) => check.label)).toEqual(['More than one practice order can be']);
  expect(JSON.stringify(run.report?.blocking)).not.toMatch(/within limit/i);
});

it('leaves an order inside the limit as it was', () => {
  expect(checked('NVDA', 20, 'USD')).toMatchObject({ passed: true, blocking: [] });
});
