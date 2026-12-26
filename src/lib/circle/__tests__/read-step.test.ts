/** A friends' read that stops says which step it stopped at, in fixed words, and nothing about who or what. */
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({ read: null as null | ((io: { step?: (step: string) => void }) => Promise<unknown>) }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null, createSupabaseServiceClient: () => null }));
// The goal message's picture is drawn with a package these tests have no use for.
vi.mock('@/lib/circle/goal-picture', () => ({ drawGoalPicture: async () => null }));
vi.mock('@/lib/circle/broadcast', async (actual) => {
  const real = await actual<typeof import('../broadcast')>();
  return {
    ...real,
    sendCircleRead: (...args: Parameters<typeof real.sendCircleRead>) => (app.read ? app.read(args[2] as never) : real.sendCircleRead(...args)),
  };
});

import { POST } from '@/app/api/circle/broadcast/route';
import { SIGNATURE_HEADER, signatureHeader } from '@/lib/updates/publish-auth';
import { buildWorldSnapshot, type DailyBars } from '@/lib/world/compute';
import { sendCircleRead, type BroadcastIo, type ReadStep } from '../broadcast';
import { CircleStoreUnreachable, type CircleMember } from '../store';

const SECRET = 'a-made-up-secret-of-over-32-characters';
/** 9am on a Wednesday in Sydney: after the morning read's time. */
const NOW_MS = Date.parse('2026-11-17T22:00:00Z');

beforeEach(() => {
  app.read = null;
  vi.stubEnv('UPDATES_PUBLISH_SECRET', SECRET);
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'made-up');
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://store.lyra.test');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'made-up');
  vi.stubGlobal('fetch', async () => { throw new Error('nothing here may reach the network'); });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the step a friends read stops at', () => {
  const member = { chatId: '1001', name: 'Sam', role: 'member', joinedAt: '2026-11-01T00:00:00Z', topics: [], holdings: [], reads: { morning: true, evening: true }, paused: false } as CircleMember;
  const start = Date.parse('2026-07-01T01:00:00Z') / 1000;
  const closes = Array.from({ length: 80 }, (_, day) => 100 + (day % 5));
  const bars: DailyBars = { closes, times: closes.map((_, day) => start + day * 86_400), timezone: 'Asia/Tokyo', period: null };
  const symbols = ['^N225', '^KS11', '^HSI', '000001.SS', '^TWII', '2330.TW', '005930.KS', '000660.KS', '8035.T', '6857.T', '0700.HK', '^STOXX', '^GDAXI', '^FTSE', 'ASML.AS', 'SAP.DE', '^GSPC', '^NDX', '^SOX', 'XLK', '^AXJO', '^VIX'];
  const board = buildWorldSnapshot(new Map(symbols.map((symbol) => [symbol, bars])), NOW_MS);

  /** Runs one read with one thing broken, and gives back every step it told. */
  async function stopsAt(broken: string): Promise<{ steps: ReadStep[]; sent: number }> {
    const steps: ReadStep[] = [];
    let sent = 0;
    const answers: Record<string, unknown> = { isClaimed: false, members: [member], ownerIds: [], lastRead: null, claimOnce: true };
    const store = new Proxy({}, {
      get: (_, name: string) => async (key?: string) => {
        if (name === broken || (name === 'claimOnce' && key?.startsWith(broken))) throw new CircleStoreUnreachable();
        return answers[name];
      },
    });
    const io = {
      store, step: (step: ReadStep) => void steps.push(step),
      send: async () => { sent += 1; if (broken === 'send') throw new Error('broken'); return { status: 'sent' }; },
      snapshot: async () => { if (broken === 'snapshot') throw new Error('broken'); return board; },
      headlines: async () => [], ipos: async () => [], holdings: async () => [], writer: { ready: () => false, write: async () => null },
      circleOn: true, groupChatId: null, updatesUrl: null,
    } as unknown as BroadcastIo;
    await expect(sendCircleRead('morning', NOW_MS, io)).rejects.toThrow();
    return { steps, sent };
  }

  it.each([
    ['isClaimed', 'check_if_sent', 0],
    ['members', 'list_members', 0],
    ['ownerIds', 'list_owners', 0],
    ['snapshot', 'read_markets', 0],
    ['saveLastRead', 'keep_read', 0],
    ['read:', 'claim_copy', 0],
    ['send', 'send_copy', 1],
    ['read-done:', 'mark_read_sent', 1],
  ])('with %s broken is %s', async (broken, step, copies) => {
    const { steps, sent } = await stopsAt(broken);
    expect(steps.at(-1)).toBe(step);
    expect(sent).toBe(copies);
  });
});

describe('what the route says about a read that stopped', () => {
  const post = () => {
    const body = JSON.stringify({ kind: 'morning', rehearsal: true });
    return POST(new NextRequest('http://lyra.test/api/circle/broadcast', { method: 'POST', body, headers: { [SIGNATURE_HEADER]: signatureHeader(SECRET, Math.floor(Date.now() / 1000), body) } }));
  };
  const stops = (error: Error) => async (io: { step?: (step: string) => void }) => {
    io.step?.('list_members');
    throw error;
  };

  it('names the step and the kind of error, never its words', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    app.read = stops(new TypeError('chat 1001 holds NVDA, key abc'));
    const answer = await post();
    expect(answer.status).toBe(500);
    expect(await answer.json()).toEqual({ ok: false, reason: 'error', step: 'list_members' });
    expect(warn.mock.calls.map(([line]) => JSON.parse(String(line)))).toEqual([{ at: 'circle.broadcast', event: 'error', step: 'list_members', error: 'TypeError' }]);
  });

  it('names the step when the shared store does not answer', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    app.read = stops(new CircleStoreUnreachable());
    const answer = await post();
    expect(answer.status).toBe(503);
    expect(await answer.json()).toEqual({ ok: false, reason: 'store_unreachable', page: true, step: 'list_members' });
    expect(JSON.parse(String(warn.mock.calls.at(-1)?.[0]))).toEqual({ at: 'circle.broadcast', event: 'store_unreachable', step: 'list_members', page: true });
  });
});

describe('what the scheduled run prints', () => {
  it('names the step, and fails', async () => {
    const server = createServer((_, res) => res.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: false, reason: 'error', step: 'list_members' })));
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    const run = await new Promise<{ code: unknown; out: string }>((done) => {
      const env = { ...process.env, UPDATES_PUBLISH_SECRET: SECRET, LYRA_CIRCLE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
      execFile(process.execPath, [join(process.cwd(), 'scripts/circle-read.mjs'), 'morning'], { env }, (error, out) => done({ code: error?.code, out }));
    });
    await new Promise((closed) => server.close(closed));
    expect(run.code).toBe(1);
    expect(run.out).toContain('"reason":"error","step":"list_members"');
    expect(run.out).toContain('::error::circle-read: the app stopped at this step: list_members.');
  });
});
