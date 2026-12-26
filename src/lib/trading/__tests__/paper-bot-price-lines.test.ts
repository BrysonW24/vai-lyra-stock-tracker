/** Typed commands in practice trading: an account's figures come with where their prices are from and the day. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const kept = vi.hoisted(() => ({ account: null as unknown }));
vi.mock('@/lib/trading/paper-account-repo', () => ({ getPaperAccountSummaryAuthAware: async () => kept.account }));
vi.mock('@/lib/trading/paper-bot', () => ({ proposeBotRun: vi.fn(), executeBotRun: vi.fn(), runClose: vi.fn() }));

import type { AiCreds } from '@/lib/ai/run-agent';
import { runPaperBotCommand } from '@/lib/trading/paper-bot-commands';

const held = { symbol: 'NVDA', quantity: 2, avgEntryPrice: 180, currentPrice: 188, currency: 'USD', unrealisedPnl: 16, unrealisedPnlPct: 4.4 };
const account = (extra: object = {}) => ({ currency: 'USD', equity: 5016, unrealisedPnl: 16, unrealisedPnlPct: 0.3, openPositions: 1, fillCount: 1, positions: [held], priceSessions: [{ market: 'US', open: false, day: '2026-12-23' }], ...extra });
const said = async (line: string) => (await runPaperBotCommand(line, { source: 'none' } as unknown as AiCreds, 'reader-1', 'reader-1')).lines;
const NAMED = "Prices: Yahoo Finance, Wednesday's close";

// Thu 24 Dec 2026, 1pm in Sydney.
beforeEach(() => void vi.useFakeTimers({ now: Date.parse('2026-12-24T02:00:00Z'), toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

describe('typed practice commands', () => {
  it.each(['status', 'positions', 'pnl'])('%s names the source and day of its prices', async (line) => {
    kept.account = account();
    expect(await said(line)).toContain(NAMED);
  });

  it.each(['status', 'positions', 'pnl'])('%s names no source when no share has a price', async (line) => {
    kept.account = account({ positions: [{ ...held, priceMissing: true }] });
    expect((await said(line)).join(' ')).not.toContain('Yahoo Finance');
  });
});
