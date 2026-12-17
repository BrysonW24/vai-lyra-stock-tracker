import { describe, expect, it } from 'vitest';
import { buildWorldSnapshot, type DailyBars } from '@/lib/world/compute';
import type { DeliveryRecord } from '@/lib/notifications/types';
import { bySizeChoice, type CompanySize } from '@/lib/company-size';
import { isPennyPrice, priceUsd } from '@/lib/preferences/penny';
import { normaliseProfile, SIZE_TICKS } from '@/lib/preferences/profile';
import { parseTickerRequest } from '@/lib/preferences/requests';
import { sendCircleRead, type BroadcastIo } from '../broadcast';
import { pennyHtml, type ScannedPrice } from '../reads';
import { CircleStore, type CircleMember } from '../store';
import { savedSizesNote, sizeKeyboard } from '../ui';
import { fakeRedis } from './fake-redis';

// 09:00 in Sydney (AEDT) on Wed 18 Nov 2026.
const NOW_MS = Date.parse('2026-11-17T22:00:00Z');

function board() {
  const start = Date.parse('2026-07-01T01:00:00Z') / 1000;
  const series = (close: number): DailyBars => ({ closes: Array.from({ length: 70 }, () => close), times: Array.from({ length: 70 }, (_, i) => start + i * 86_400), timezone: 'Asia/Tokyo', period: null });
  const map = new Map<string, DailyBars>();
  for (const symbol of ['^N225', '^KS11', '^HSI', '000001.SS', '^TWII', '2330.TW', '005930.KS', '000660.KS', '8035.T', '6857.T', '0700.HK', '^STOXX', '^GDAXI', '^FTSE', 'ASML.AS', 'SAP.DE', '^GSPC', '^NDX', '^SOX', '^AXJO']) map.set(symbol, series(100));
  map.set('AUDUSD=X', series(0.65));
  return buildWorldSnapshot(map, NOW_MS);
}

const SCANNED: ScannedPrice[] = [
  { symbol: 'CHEAP', price: 3.214, day: '2026-11-17' },
  { symbol: 'FIVE', price: 5, day: '2026-11-17' },
  { symbol: 'DEAR', price: 180, day: '2026-11-17' },
  { symbol: 'ZZZ.AX', price: 6, day: '2026-11-17' },
  { symbol: 'ZERO', price: 0, day: null },
];

const person = (chatId: string, capTiers: CircleMember['capTiers']): CircleMember => ({
  chatId, name: chatId, role: 'member', joinedAt: '2026-11-01T00:00:00Z', topics: [], capTiers, holdings: [], reads: { morning: true, evening: true }, paused: false,
});

async function send(members: CircleMember[], scannedPrices: BroadcastIo['scannedPrices']) {
  const store = new CircleStore(fakeRedis().redis);
  for (const member of members) await store.saveMember(member);
  const sent = new Map<string, string>();
  await sendCircleRead('morning', NOW_MS, {
    store,
    send: async (chatId, text) => {
      sent.set(chatId, text);
      return { status: 'sent' } as DeliveryRecord;
    },
    snapshot: async () => board(),
    headlines: async () => [],
    ipos: async () => [],
    holdings: async (symbols) => symbols.map(() => null),
    writer: { ready: () => false, write: async () => null },
    circleOn: true,
    groupChatId: null,
    updatesUrl: null,
    scannedPrices,
  });
  return sent;
}

describe('the penny tick: a share priced under US$5', () => {
  it('is its own tick, apart from micro, and typing "penny stocks" means it', () => {
    expect(SIZE_TICKS.map((tick) => tick.id)).toEqual(['penny', 'micro', 'small', 'mid', 'large', 'mega']);
    expect(normaliseProfile({ capTiers: ['penny', 'micro'] }).capTiers).toEqual(['penny', 'micro']);
    expect(sizeKeyboard(['penny']).inline_keyboard[0]![0]).toEqual({ text: '✅ Penny (under US$5 a share)', callback_data: 'cl:c:penny' });
    expect(parseTickerRequest('more penny stocks please').tiers).toEqual(['penny']);
    expect(parseTickerRequest('more micro caps please').tiers).toEqual(['micro']);
  });

  it('screens on the price in US dollars, and never guesses a currency it has no rate for', () => {
    expect(isPennyPrice('CHEAP', 4.99)).toBe(true);
    expect(isPennyPrice('FIVE', 5)).toBe(false);
    expect(priceUsd('ZZZ.AX', 6, { AUD: 0.65 })).toBeCloseTo(3.9);
    expect(priceUsd('ZZZ.AX', 6)).toBeNull();
    expect(priceUsd('005930.KS', 4, { AUD: 0.65 })).toBeNull();
    expect(priceUsd('BRK.B', 4)).toBe(4);
  });

  it('says plainly when nothing is under US$5, and when prices could not be read', () => {
    expect(pennyHtml([{ symbol: 'DEAR', price: 180, day: null }], 0.65)).toContain('None of the names Lyra scans is under US$5');
    expect(pennyHtml(null)).toContain('could not read share prices');
  });

  it('puts the list in the read of the person who ticked it, and nobody else', async () => {
    const sent = await send([person('1', ['penny']), person('2', ['micro'])], async () => SCANNED);
    expect(sent.get('1')).toContain('Shares under US$5');
    expect(sent.get('1')).toContain('• CHEAP US$3.21');
    expect(sent.get('1')).toContain('• ZZZ.AX US$3.90');
    expect(sent.get('1')).not.toMatch(/FIVE|DEAR|ZERO/);
    expect(sent.get('2')).not.toContain('Shares under US$5');
  });

  it('does not read prices when nobody ticked it, and still sends when the read fails', async () => {
    let reads = 0;
    await send([person('2', [])], async () => {
      reads += 1;
      return SCANNED;
    });
    expect(reads).toBe(0);
    const sent = await send([person('1', ['penny'])], async () => {
      throw new Error('down');
    });
    expect(sent.get('1')).toContain('could not read share prices');
  });

  it('orders the radar with penny-priced names first', () => {
    const rows = [{ symbol: 'DEAR', close: 180 }, { symbol: 'CHEAP', close: 3 }];
    const ordered = bySizeChoice(rows, (row) => row.symbol, new Map<string, CompanySize>(), ['penny'], (row) => isPennyPrice(row.symbol, row.close));
    expect(ordered.map((row) => row.symbol)).toEqual(['CHEAP', 'DEAR']);
    expect(savedSizesNote(['penny'])).toContain('under US$5');
    expect(savedSizesNote(['micro'])).toBe('Reads are not sorted by size yet.');
  });
});
