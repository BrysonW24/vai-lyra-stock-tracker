/**
 * Links that sent people to /settings for things that are not there (Lyra-comms, 17 Dec). /settings is
 * the scan list and strategy rules; the money goal is set in the goal panel on Home, message times on
 * /account/schedule, and Telegram and the morning and evening read on /account/notifications.
 * No message is sent: every reply here is built against a fake database.
 */
import { describe, expect, it } from 'vitest';
import { fakeSupabase, type Answer, type Call } from '@/lib/__tests__/fake-supabase';
import { accountAnswer } from '@/lib/notifications/telegram-account-replies';
import { runAction, type Action } from '@/lib/notifications/telegram-actions';
import { computePortfolioActions } from '@/lib/portfolio-actions';

const BASE = 'https://lyra.example';
const NOW = new Date('2026-12-07T01:00:00Z');

const ask = (question: 'why' | 'goal', answer: (call: Call) => Answer) =>
  accountAnswer(question, '', { client: fakeSupabase(answer).client as never, userId: 'u1', base: BASE, now: NOW });

const press = (action: Action, answer: (call: Call) => Answer) =>
  runAction(action, { client: fakeSupabase(answer).client as never, chatId: '77', base: BASE, now: NOW });

const paired = (call: Call): Answer =>
  call.table === 'notification_channels' || call.table === 'telegram_chat_proofs' ? { data: { user_id: 'u1' } } : { data: null };

describe('links that used to say /settings', () => {
  it('the "Behind pace on your goal" action opens the goal panel on Home', () => {
    const actions = computePortfolioActions({ holdings: [], cashAvailable: 0, equity: 0, riskComfort: null, maxPositionPct: 100, goalBehind: true });
    expect(actions.find((action) => action.kind === 'goal_behind')?.href).toBe('/?goal=1#goal');
  });

  it('/goal on Telegram points to the goal panel, set or not', async () => {
    expect(await ask('goal', () => ({ data: { goal_target_amount: 50000 } }))).toContain(`${BASE}/?goal=1#goal`);
    expect(await ask('goal', () => ({ data: null }))).toContain(`${BASE}/?goal=1#goal`);
  });

  it('/why on Telegram points to the message times', async () => {
    const reply = await ask('why', () => ({ data: { alert_mode: 'quiet' } }));
    expect(reply).toContain(`${BASE}/account/schedule`);
    expect(reply).not.toContain('/settings');
  });

  it('the Telegram buttons point to Notifications, where Telegram and the reads are', async () => {
    expect((await press({ what: 'x', symbol: 'NVDA' }, () => ({ data: [] }))).text).toContain(`${BASE}/account/notifications`);
    const off = (await press({ what: 'noreads' }, paired)).text;
    expect(off).toBe(`The morning and evening reads are off.\nTurn them back on here: ${BASE}/account/notifications`);
  });
});
