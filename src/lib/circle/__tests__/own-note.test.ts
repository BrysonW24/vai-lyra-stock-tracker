import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildWorldSnapshot, type DailyBars, type InstrumentMove } from '@/lib/world/compute';
import type { DeliveryRecord } from '@/lib/notifications/types';
import { sendCircleRead, type BroadcastIo } from '../broadcast';
import { estimateNoteTokens, PERSONAL_NOTE_TOKENS_PER_DAY } from '../personal-budget';
import type { NoteWriter } from '../reads';
import { CircleStore, type CircleMember } from '../store';
import { fakeRedis } from './fake-redis';

// 09:00 in Sydney (AEDT) on Wed 18 Nov 2026.
const NOW_MS = Date.parse('2026-11-17T22:00:00Z');
const SHARED = 'Markets in Asia closed lower on the day.';
const OWN = 'Your part of the world closed lower on the day.';

function board() {
  const start = Date.parse('2026-07-01T01:00:00Z') / 1000;
  const series: DailyBars = { closes: [...Array.from({ length: 69 }, () => 100), 97], times: Array.from({ length: 70 }, (_, i) => start + i * 86_400), timezone: 'Asia/Tokyo', period: null };
  const map = new Map<string, DailyBars>();
  for (const symbol of ['^N225', '^KS11', '^HSI', '000001.SS', '^TWII', '2330.TW', '005930.KS', '000660.KS', '8035.T', '6857.T', '0700.HK', '^STOXX', '^GDAXI', '^FTSE', 'ASML.AS', 'SAP.DE', '^GSPC', '^NDX', '^SOX', '^AXJO']) map.set(symbol, series);
  return buildWorldSnapshot(map, NOW_MS);
}

const person = (chatId: string, extra: Partial<CircleMember> = {}): CircleMember => ({
  chatId, name: `Friend ${chatId}`, role: 'member', joinedAt: '2026-11-01T00:00:00Z', topics: [], capTiers: [], holdings: [], reads: { morning: true, evening: true }, paused: false, ...extra,
});

interface Call {
  system: string;
  own: boolean;
}

/** A writer that answers the shared note and each person's own with different words. */
function writerOf(ownText: string | null = OWN) {
  const calls: Call[] = [];
  const writer: NoteWriter = {
    ready: () => true,
    write: async (system, prompt) => {
      const own = prompt.includes('This note is for one reader');
      calls.push({ system, own });
      const text = own ? ownText : SHARED;
      return text === null ? null : { text, model: 'groq:test' };
    },
  };
  return { writer, calls };
}

async function send(members: CircleMember[], extra: Partial<BroadcastIo> = {}, store = new CircleStore(fakeRedis().redis)) {
  for (const member of members) await store.saveMember(member);
  const sent = new Map<string, string>();
  const moves = board().moves;
  const result = await sendCircleRead('morning', NOW_MS, {
    store,
    send: async (chatId, text) => {
      sent.set(chatId, text);
      return { status: 'sent' } as DeliveryRecord;
    },
    snapshot: async () => board(),
    headlines: async () => [],
    ipos: async () => [],
    holdings: async (symbols) => symbols.map((symbol): InstrumentMove => ({ ...moves[0]!, symbol, label: symbol })),
    circleOn: true,
    groupChatId: null,
    updatesUrl: null,
    ...extra,
  });
  return { sent, result };
}

afterEach(() => vi.unstubAllEnvs());

describe('a circle note written for one person', () => {
  it('is written from what they follow and hold, and never names them', async () => {
    const { writer, calls } = writerOf();
    const { sent, result } = await send([person('1', { topics: ['asia'], holdings: ['NVDA'] }), person('2', { holdings: ['SOFI'] }), person('3')], { writer });
    expect(sent.get('1')).toContain(OWN);
    expect(sent.get('3')).toContain(SHARED);
    expect(sent.get('3')).not.toContain(OWN);
    expect(result.ownNotes).toBe(2);
    const own = calls.filter((call) => call.own);
    expect(own).toHaveLength(2);
    const one = own.find((call) => call.system.includes('- NVDA:'))!;
    expect(one.system).toContain('Follows: asia.');
    expect(one.system).not.toContain('SOFI');
    expect(own.every((call) => !call.system.includes('Friend '))).toBe(true);
  });

  it('gets the same checks: advice, or a figure, leaves them the shared note', async () => {
    for (const bad of ['You should buy NVDA today.', 'NVDA fell 3% on the day.']) {
      const { writer } = writerOf(bad);
      const { sent } = await send([person('1', { holdings: ['NVDA'] })], { writer });
      expect(sent.get('1')).toContain(SHARED);
      expect(sent.get('1')).not.toContain(bad);
    }
  });

  it('falls back to the shared note when the call fails', async () => {
    const { writer } = writerOf(null);
    const { sent, result } = await send([person('1', { topics: ['us'] })], { writer });
    expect(sent.get('1')).toContain(SHARED);
    expect(result).toMatchObject({ delivered: 1, ownNotes: 0 });
  });

  it('stops at the day\'s allowance and gives the rest the shared note', async () => {
    const { writer, calls } = writerOf();
    const members = ['1', '2', '3'].map((id) => person(id, { topics: ['asia'] }));
    // Room for one call of about this size, not two.
    const first = await send(members.slice(0, 1), { writer });
    expect(first.result.ownNotes).toBe(1);
    const cost = estimateNoteTokens(calls.find((call) => call.own)!.system, 'x'.repeat(700));
    vi.stubEnv('LYRA_PERSONAL_NOTE_TOKENS_PER_DAY', String(Math.round(cost * 1.5)));
    const { result, sent } = await send(members, { writer });
    expect(result.ownNotes).toBe(1);
    expect([...sent.values()].filter((text) => text.includes(SHARED))).toHaveLength(2);
    expect(cost).toBeLessThan(PERSONAL_NOTE_TOKENS_PER_DAY / 12);
  });

  it('is off at an allowance of 0, when the count cannot be kept, and once the route is short of time', async () => {
    const members = [person('1', { topics: ['asia'] })];

    vi.stubEnv('LYRA_PERSONAL_NOTE_TOKENS_PER_DAY', '0');
    const off = writerOf();
    expect((await send(members, { writer: off.writer })).result.ownNotes).toBe(0);
    expect(off.calls.some((call) => call.own)).toBe(false);
    vi.unstubAllEnvs();

    const uncounted = writerOf();
    const store = new CircleStore(fakeRedis().redis);
    store.spend = async () => {
      throw new Error('upstash 503');
    };
    expect((await send(members, { writer: uncounted.writer }, store)).sent.get('1')).toContain(SHARED);
    expect(uncounted.calls.some((call) => call.own)).toBe(false);

    const late = writerOf();
    let at = 0;
    expect((await send(members, { writer: late.writer, clock: () => (at += 31_000) })).result.ownNotes).toBe(0);
  });
});
