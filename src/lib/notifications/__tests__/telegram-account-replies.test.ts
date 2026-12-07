import { describe, expect, it } from 'vitest';
import { fakeSupabase, type Answer, type Call } from '@/lib/__tests__/fake-supabase';
import { accountAnswer } from '../telegram-account-replies';
import { parseMessage } from '../telegram-commands';
import { menuFor } from '../telegram-menu';

function ask(question: 'why' | 'level' | 'goal' | 'week' | 'when', args: string, answer: (call: Call) => Answer = () => ({ data: null })) {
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

  // The columns of supabase/migrations/009: quiet_start and quiet_end.
  it('says the quiet hours the reader set', async () => {
    const set = ask('when', '', () => ({ data: { quiet_hours_enabled: true, quiet_start: '23:30:00', quiet_end: '06:15:00' } }));
    expect(await set.reply).toContain('Quiet hours: 23:30 to 06:15.');
    expect(await ask('when', '', () => ({ data: { quiet_hours_enabled: false, quiet_start: '23:30:00' } })).reply).toContain('Quiet hours are off.');
  });

  it('never tells the reader what to do', async () => {
    for (const question of ['why', 'level', 'goal', 'week', 'when'] as const) {
      expect(await ask(question, '').reply).not.toMatch(/\b(buy|sell|trim|should|consider|recommend)\b/i);
    }
  });
});
