import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loopByType, loopReport, sendWeeklyLoopReport, worstType } from '../loop-report';
import { countTradeAfterMessage } from '../next-step';

const counts = {
  'briefing|telegram|accepted|all|code': 100,
  'briefing|telegram|stopped|all|code': 2,
  'briefing|telegram|rated_up|all|code': 9,
  'briefing|telegram|rated_down|all|code': 1,
  'briefing|telegram|accepted|small|code': 40,
  'alert|app|accepted|all|code': 50,
  'alert|app|paused|all|code': 5,
  'fun_fact|telegram|accepted|all|code': 3,
  'fun_fact|telegram|stopped|all|code': 3,
};

describe('the weekly loop report', () => {
  it('names the type with the most stops per send, ignoring size rows and types with too few sends', () => {
    expect(loopByType(counts).find((row) => row.type === 'briefing')).toMatchObject({ sends: 100, stopRate: 0.02, ratedUpShare: 0.9 });
    expect(worstType(loopByType(counts))!.type).toBe('alert');
    expect(loopReport(counts, 7)).toContain('Doing worst: alert (stopped 10%');
  });

  it('names no worst type on too few sends, and says when there is nothing', () => {
    expect(loopReport({ 'alert|app|accepted|all|code': 4 }, 7)).toContain('none is named worst');
    expect(loopReport({}, 7)).toContain('nothing recorded');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sends nothing and claims nothing unless LOOP_REPORT_ENABLED is exactly 1', async () => {
    const send = vi.fn(async () => ({}));
    const redis = vi.fn(async () => 'OK');
    const ownerIds = vi.fn(async () => ['1']);
    for (const value of ['', '0', 'true', ' 1']) {
      vi.stubEnv('LOOP_REPORT_ENABLED', value);
      expect(await sendWeeklyLoopReport({ ownerIds, send, redis }, Date.parse('2026-12-11T08:15:00Z'))).toBe(0);
    }
    expect([ownerIds.mock.calls.length, redis.mock.calls.length, send.mock.calls.length]).toEqual([0, 0, 0]);
  });

  it('goes to the owners once, on a Sydney Friday only, when switched on', async () => {
    vi.stubEnv('LOOP_REPORT_ENABLED', '1');
    const seen = new Set<string>();
    const redis = async (command: (string | number)[]) => {
      if (command[0] !== 'SET') return [];
      if (seen.has(String(command[1]))) return null;
      seen.add(String(command[1]));
      return 'OK';
    };
    const send = vi.fn(async () => ({}));
    const io = { ownerIds: async () => ['1', '2'], send, redis };
    // 2026-12-11T08:15Z is Friday evening in Sydney; a day earlier is Thursday.
    expect(await sendWeeklyLoopReport(io, Date.parse('2026-12-10T08:15:00Z'))).toBe(0);
    expect(await sendWeeklyLoopReport(io, Date.parse('2026-12-11T08:15:00Z'))).toBe(2);
    expect(await sendWeeklyLoopReport(io, Date.parse('2026-12-11T08:45:00Z'))).toBe(0);
    expect(send).toHaveBeenCalledTimes(2);

    // One Sydney Friday spans two UTC dates (the 17th and the 18th): still one report.
    expect(await sendWeeklyLoopReport(io, Date.parse('2026-12-17T23:30:00Z'))).toBe(2);
    expect(await sendWeeklyLoopReport(io, Date.parse('2026-12-18T00:30:00Z'))).toBe(0);
  });
});

describe('a trade logged after a message', () => {
  const client = (deliveries: unknown[], type: string) => {
    const chain = (data: unknown) => {
      const query: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'gte', 'order']) query[method] = () => query;
      query.limit = async () => ({ data });
      query.maybeSingle = async () => ({ data });
      return query;
    };
    return { from: (table: string) => chain(table === 'notification_deliveries' ? deliveries : { type }) } as unknown as SupabaseClient;
  };
  const store = () => {
    const commands: (string | number)[][] = [];
    const claimed = new Set<string>();
    return {
      commands,
      redis: async (command: (string | number)[]) => {
        commands.push(command);
        if (command[0] !== 'SET') return 1;
        if (claimed.has(String(command[1]))) return null;
        claimed.add(String(command[1]));
        return 'OK';
      },
    };
  };

  it('counts the message once, by type and channel, with nothing about the reader', async () => {
    const { commands, redis } = store();
    const db = client([{ id: 'd1', channel: 'push', event_id: 'e1' }], 'ai_briefing');
    expect(await countTradeAfterMessage(db, 'user-1', redis)).toBe(true);
    expect(await countTradeAfterMessage(db, 'user-1', redis)).toBe(false);
    const written = commands.filter((command) => command[0] === 'HINCRBY');
    expect(written.map((command) => command[2])).toEqual(['briefing|app|traded_after|all|code']);
    expect(JSON.stringify(commands)).not.toContain('user-1');
  });

  it('counts nothing for a test message, no message, or a store that fails', async () => {
    const { redis } = store();
    expect(await countTradeAfterMessage(client([{ id: 'd1', channel: 'telegram', event_id: 'e1' }], 'test_notification'), 'u', redis)).toBe(false);
    expect(await countTradeAfterMessage(client([], 'ai_briefing'), 'u', redis)).toBe(false);
    expect(await countTradeAfterMessage(client([{ id: 'd1', channel: 'telegram', event_id: 'e1' }], 'ai_briefing'), 'u', async () => { throw new Error('down'); })).toBe(false);
  });
});
