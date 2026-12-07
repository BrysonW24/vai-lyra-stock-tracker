import { describe, expect, it } from 'vitest';
import { fakeSupabase, type Answer, type Call } from '@/lib/__tests__/fake-supabase';
import { actionKeyboard, parseActionData, runAction, type Action } from '../telegram-actions';

const run = (action: Action, answer: (call: Call) => Answer) => {
  const db = fakeSupabase(answer);
  return { db, reply: runAction(action, { client: db.client as never, chatId: '77', base: 'https://lyra.example', now: new Date('2026-12-07T01:00:00Z') }) };
};
const paired = (call: Call): Answer =>
  call.table === 'notification_channels' || call.table === 'telegram_chat_proofs'
    ? { data: { user_id: 'u1' } }
    : call.table === 'watchlist_items'
      ? { data: [{ symbol: 'NVDA' }, { symbol: 'AMD' }] }
      : { data: { muted_symbols: ['TSLA'] } };

describe('the buttons under a scheduled message', () => {
  it('are the four, with a link only when it is https', () => {
    const texts = actionKeyboard('https://lyra.example/updates').inline_keyboard.flat().map((button) => button.text);
    expect(texts).toEqual(['Why?', 'Mute a name', 'Less like this', 'Open in Lyra']);
    expect(actionKeyboard('http://localhost:3000').inline_keyboard.flat()).toHaveLength(3);
  });

  it('parse only their own closed list', () => {
    expect(parseActionData('act:x:CBA.AX')).toEqual({ what: 'x', symbol: 'CBA.AX' });
    expect(parseActionData('act:why')).toEqual({ what: 'why' });
    for (const bad of ['act:x:<b>', 'act:drop', 'act:why:NVDA', 'cl:why', undefined]) expect(parseActionData(bad)).toBeNull();
  });

  it('offers the reader their own names, and mutes the one tapped without losing earlier mutes', async () => {
    const menu = await run({ what: 'mute' }, paired).reply;
    expect(menu.keyboard?.inline_keyboard.flat().map((button) => button.callback_data)).toEqual(['act:x:NVDA', 'act:x:AMD']);
    const muting = run({ what: 'x', symbol: 'NVDA' }, paired);
    expect((await muting.reply).text).toContain('Alerts about NVDA are muted');
    expect(muting.db.calls.find((call) => call.op === 'upsert')).toMatchObject({ table: 'user_alert_preferences', payload: { user_id: 'u1', muted_symbols: ['TSLA', 'NVDA'] } });
  });

  it('undoes a mute from the button, and says so plainly when the name is not muted', async () => {
    const reply = await run({ what: 'x', symbol: 'NVDA' }, paired).reply;
    expect(reply.text).toBe('Alerts about NVDA are muted. /muted lists your muted names.');
    expect(reply.keyboard?.inline_keyboard[0][0]).toEqual({ text: 'Undo', callback_data: 'act:u:NVDA' });
    expect(parseActionData('act:u:NVDA')).toEqual({ what: 'u', symbol: 'NVDA' });
    const undo = run({ what: 'u', symbol: 'TSLA' }, paired);
    expect((await undo.reply).text).toBe('Alerts about TSLA are on again.');
    expect(undo.db.calls.find((call) => call.op === 'upsert')).toMatchObject({ payload: { user_id: 'u1', muted_symbols: [] } });
    expect((await run({ what: 'u', symbol: 'AMD' }, paired).reply).text).toContain('AMD is not muted');
  });

  it('writes nothing when the mutes already saved cannot be read', async () => {
    const failing = run({ what: 'x', symbol: 'NVDA' }, (call) => (call.table === 'user_alert_preferences' && call.op === 'select' ? { data: null, error: { message: 'timeout' } } : paired(call)));
    expect((await failing.reply).text).toBe('That could not be saved - try again in a minute.');
    expect(failing.db.calls.some((call) => call.op === 'upsert')).toBe(false);
  });

  it('never reports a failed read as an empty answer', async () => {
    const failOn = (table: string) => (call: Call) => (call.table === table ? { data: null, error: { message: 'timeout' } } : paired(call));
    expect((await run({ what: 'mute' }, failOn('watchlist_items')).reply).text).toBe('Your watchlist could not be read - try again in a minute.');
    expect((await run({ what: 'why' }, failOn('user_alert_preferences')).reply).text).toBe('Your settings could not be read - try again in a minute.');
    for (const what of ['why', 'mute', 'less'] as const) {
      const unreadable = run({ what }, failOn('notification_channels'));
      expect((await unreadable.reply).text).toBe('Your account could not be read - try again in a minute.');
      expect(unreadable.db.calls.some((call) => call.op === 'upsert')).toBe(false);
    }
  });

  it('says that the daily summary takes the evening AI briefing with it', async () => {
    expect((await run({ what: 'less' }, paired).reply).text).toContain('includes the evening AI briefing');
    expect((await run({ what: 'nodaily' }, paired).reply).text).toBe('The daily summary and the evening AI briefing are off.');
  });

  it('turns off the summary the reader picks', async () => {
    const off = run({ what: 'noweekly' }, paired);
    expect((await off.reply).text).toBe('The weekly report is off.');
    expect(off.db.calls.find((call) => call.op === 'upsert')).toMatchObject({ payload: { weekly_digest_enabled: false } });
  });

  it('writes nothing for a chat with no account', async () => {
    const stranger = run({ what: 'x', symbol: 'NVDA' }, () => ({ data: [] }));
    expect((await stranger.reply).text).toContain('connected Lyra account');
    expect(stranger.db.calls.some((call) => call.op === 'upsert')).toBe(false);
  });
});
