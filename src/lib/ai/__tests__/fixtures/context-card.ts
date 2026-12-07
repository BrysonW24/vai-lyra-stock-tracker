/** A made-up reader. The chat eval cases in lyra-evals/sets/chat.json quote this card. */
import type { ContextCard } from '@/lib/ai/context-card';

export const madeUpCard: ContextCard = {
  version: 1,
  builtAt: '2026-12-07T00:00:00.000Z',
  currency: 'AUD',
  timeZone: 'Australia/Sydney',
  slots: null,
  holdings: [
    { symbol: 'AMD', quantity: 20, value: 4100, weightPct: 33.06, price: 131.2, priceCurrency: 'USD', priceAsOf: '2026-12-04T00:00:00Z', plan: 'at_or_below_stop', stop: 140, target: null },
    { symbol: 'NVDA', quantity: 30, value: 8300, weightPct: 66.94, price: 178.5, priceCurrency: 'USD', priceAsOf: '2026-12-04T00:00:00Z', plan: 'no_plan', stop: null, target: null },
  ],
  goal: { target: 50000, current: 14400, toGo: 35600, progressPct: 28.8, monthlyContribution: null },
  follows: { watch: [], subjects: [], capTiers: [] },
  openRules: [{ symbol: 'AMD', kind: 'stop', value: 140 }],
  messages: [{ type: 'signal', title: 'AMD crossed 999', at: '2026-12-01T00:00:00Z' }],
  ratings: [],
  unread: [],
};
