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
    expect(JSON.stringify(db.calls[0])).toContain('u1');
  });

  it('refuses a level it cannot read, and says when a name is not watched', async () => {
    const bad = ask('level', 'NVDA soon');
    expect(await bad.reply).toContain('/level NVDA 120');
    expect(bad.db.calls).toHaveLength(0);
    expect(await ask('level', 'AMD 90', () => ({ data: [] })).reply).toContain('not on your watchlist');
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
