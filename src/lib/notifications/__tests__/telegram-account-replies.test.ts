import { describe, expect, it } from 'vitest';
import { fakeSupabase, type Answer, type Call } from '@/lib/__tests__/fake-supabase';
import { accountAnswer } from '../telegram-account-replies';
import { parseMessage } from '../telegram-commands';
import { menuFor } from '../telegram-menu';

function ask(question: 'why' | 'level' | 'goal' | 'week' | 'when' | 'muted' | 'unmute', args: string, answer: (call: Call) => Answer = () => ({ data: null })) {
  const db = fakeSupabase(answer);
  const reply = accountAnswer(question, args, { client: db.client as never, userId: 'u1', base: 'https://lyra.example', now: new Date('2026-12-07T01:00:00Z') });
  return { db, reply };
}

describe('/why /level /goal /week /when', () => {
  it('are parsed and listed in the one menu', () => {
    for (const name of ['why', 'level', 'goal', 'week', 'when']) {
      expect(parseMessage(`/${name}`)).toMatchObject({ command: name });
      expect(menuFor('default').map((row) => row.command)).toContain(name);
    }
  });

  it('saves a level only on the reader own watched name', async () => {
    const { db, reply } = ask('level', 'nvda $120', () => ({ data: [{ symbol: 'NVDA' }] }));
    expect(await reply).toContain('your NVDA level is $120.00');
    expect(db.calls[0]).toMatchObject({ table: 'watchlist_items', op: 'update', payload: { target_price: 120 } });
    // Dated, so a level read across a share split knows when it was set.
    expect(db.calls[0].payload).toHaveProperty('updated_at');
    expect(JSON.stringify(db.calls[0])).toContain('u1');
  });

  it('refuses a level it cannot read, and says when a name is not watched', async () => {
    const bad = ask('level', 'NVDA soon');
    expect(await bad.reply).toContain('/level NVDA 120');
    expect(bad.db.calls).toHaveLength(0);
    expect(await ask('level', 'AMD 90', () => ({ data: [] })).reply).toContain('not on your watchlist');
  });

  // The columns of supabase/migrations/009: quiet_start and quiet_end.
  it('says the quiet hours the reader set', async () => {
    const set = ask('when', '', () => ({ data: { quiet_hours_enabled: true, quiet_start: '23:30:00', quiet_end: '06:15:00' } }));
    expect(await set.reply).toContain('Quiet hours: 23:30 to 06:15.');
    expect(await ask('when', '', () => ({ data: { quiet_hours_enabled: false, quiet_start: '23:30:00' } })).reply).toContain('Quiet hours are off.');
  });

  it('promises a check only on a name Lyra scans', async () => {
    const answers = (scannedRows: { symbol: string }[]) => (call: Call) => (call.table === 'stock_tickers' ? { data: scannedRows } : { data: [{ symbol: 'NVDA', target_price: 120 }] });
    expect(await ask('level', 'NVDA 120', answers([{ symbol: 'NVDA' }])).reply).toContain('Lyra scans NVDA');
    const unscanned = await ask('level', 'NVDA 120', answers([])).reply;
    expect(unscanned).toContain('It is not checked yet');
    expect(unscanned).not.toContain('tells you when');
    expect(await ask('level', '', answers([])).reply).toContain('saved, not yet checked');
    for (const question of ['when', 'week'] as const) expect(await ask(question, '').reply).toContain('names Lyra scans');
  });

  it('does not promise a message to an account that muted its alerts', async () => {
    const muted = (call: Call) => (call.table === 'stock_tickers' ? { data: [{ symbol: 'NVDA' }] } : call.table === 'user_alert_preferences' ? { data: { alert_mode: 'muted' } } : { data: [{ symbol: 'NVDA', target_price: 120 }] });
    const reply = await ask('level', 'NVDA 120', muted).reply;
    expect(reply).toContain('your alerts are muted');
    expect(reply).not.toContain('tells you when');
  });

  // Only an account that would be sent the alert is told one is coming.
  it.each([
    ['briefs only with level alerts off', { frequency: 'briefings_only', alert_mode: 'live', level_alerts: false }, 'Your price level alerts are off, so no alert will be sent.'],
    ['alerts switched off', { alert_mode: 'live', alerts_enabled: false }, 'Your alerts are paused, so no alert will be sent.'],
    ['snoozed', { alert_mode: 'live', muted_until: '2026-12-07T02:00:00Z' }, 'Your alerts are paused, so no alert will be sent.'],
    ['level alerts off', { level_alerts: false }, 'Your price level alerts are off, so no alert will be sent.'],
  ])('promises no alert at a level, in any reply: %s', async (_name, prefs, words) => {
    const account = (call: Call) => (call.table === 'stock_tickers' ? { data: [{ symbol: 'NVDA' }] } : call.table === 'user_alert_preferences' ? { data: prefs } : { data: [{ symbol: 'NVDA', target_price: 120 }] });
    expect(await ask('level', 'NVDA 120', account).reply).toBe(`Saved: your NVDA level is $120.00. ${words}`);
    for (const [question, args] of [['level', ''], ['why', ''], ['when', '']] as const) expect(await ask(question, args, account).reply).toContain(words);
    expect(await ask('why', '', account).reply).not.toMatch(/you chose|reach you only/i);
  });

  it('still promises one to an account that is sent it, and none when the settings cannot be read or the name is muted', async () => {
    const reply = (prefs: Answer) => ask('level', 'NVDA 120', (call) => (call.table === 'stock_tickers' ? { data: [{ symbol: 'NVDA' }] } : call.table === 'user_alert_preferences' ? prefs : { data: [{ symbol: 'NVDA', target_price: 120 }] })).reply;
    for (const row of [null, { frequency: 'briefings_only', alert_mode: 'live' }, { alert_mode: 'live' }, { alert_mode: 'quiet' }, { alert_mode: 'live', muted_until: '2026-12-07T00:59:00Z' }]) expect(await reply({ data: row })).toContain('tells you when an hourly close crosses it');
    expect(await reply({ data: null, error: { message: 'timeout' } })).toContain('cannot say if an alert will be sent');
    const muted = await reply({ data: { alert_mode: 'live', muted_symbols: ['NVDA'] } });
    expect(muted).toContain('/unmute NVDA turns them on.');
    expect(muted).not.toContain('tells you when');
  });

  it('says what reaches an account on briefs only', async () => {
    expect(await ask('why', '', () => ({ data: { frequency: 'briefings_only', alert_mode: 'live' } })).reply).toContain('You get the daily reads, and single stocks reach you only when they cross a level you set.');
  });

  it('lists muted names with a way to unmute each, and unmutes only that one', async () => {
    const two = () => ({ data: { muted_symbols: ['NVDA', 'CBA.AX'] } });
    expect(await ask('muted', '', two).reply).toBe('Alerts are muted for:\nNVDA - /unmute NVDA\nCBA.AX - /unmute CBA.AX');
    expect(await ask('muted', '').reply).toBe('You have no muted names.');
    const off = ask('unmute', '$nvda', two);
    expect(await off.reply).toBe('Alerts about NVDA are on again.');
    expect(off.db.calls.find((call) => call.op === 'upsert')).toMatchObject({ payload: { muted_symbols: ['CBA.AX'] } });
    expect(parseMessage('/muted')).toMatchObject({ command: 'muted' });
  });

  it('never tells the reader what to do', async () => {
    for (const question of ['why', 'level', 'goal', 'week', 'when'] as const) {
      expect(await ask(question, '').reply).not.toMatch(/\b(buy|sell|trim|should|consider|recommend)\b/i);
    }
  });
});
