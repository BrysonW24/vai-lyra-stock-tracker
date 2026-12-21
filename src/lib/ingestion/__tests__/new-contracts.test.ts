import { describe, expect, it } from 'vitest';
import { fetchNewContracts, plainDescription, readNewContracts, storeNewContracts } from '@/lib/ingestion/new-contracts';

const COMPANIES = [{ symbol: 'LMT', name: 'Lockheed Martin' }, { symbol: 'POWL', name: 'Powell Industries' }];
const row = (over: Record<string, unknown> = {}) => ({
  generated_internal_id: 'CONT_AWD_1',
  'Recipient Name': 'LOCKHEED MARTIN CORPORATION',
  'Awarding Agency': 'Department of Homeland Security',
  'Award Amount': 200_000_000,
  'Base Obligation Date': '2026-12-15',
  Description: 'OVERHAUL OF GEARBOXES FOR USCG MH-60T AIRCRAFT',
  ...over,
});
const reply = (results: unknown[], sent: { body?: string } = {}) => async (_url: string, init: RequestInit) => {
  sent.body = String(init.body);
  return { ok: true, status: 200, json: async () => ({ results }) };
};
const now = new Date('2026-12-21T01:00:00Z');

describe('fetchNewContracts', () => {
  it('asks for new awards of the last seven days only, largest first', async () => {
    const sent: { body?: string } = {};
    await fetchNewContracts(COMPANIES, { fetchImpl: reply([], sent), now });
    const body = JSON.parse(sent.body!);
    expect(body.filters.time_period).toEqual([{ start_date: '2026-12-14', end_date: '2026-12-21', date_type: 'new_awards_only' }]);
    expect([body.sort, body.order]).toEqual(['Award Amount', 'desc']);
  });

  it('gives a ticker only when the recipient is the company, never a subsidiary or a namesake', async () => {
    const read = await fetchNewContracts(COMPANIES, {
      now,
      fetchImpl: reply([
        row(),
        row({ generated_internal_id: '2', 'Recipient Name': 'SIKORSKY AIRCRAFT CORPORATION' }),
        row({ generated_internal_id: '3', 'Recipient Name': 'POWELL INDUSTRIES, INC.', 'Recipient UEI': 'VEPWEWJ7J1L5' }),
      ]),
    });
    expect(read.ok && read.contracts.map((c) => c.tickers)).toEqual([['LMT'], [], []]);
  });

  it('drops a row with no record, date or positive amount', async () => {
    const read = await fetchNewContracts(COMPANIES, {
      now,
      fetchImpl: reply([row({ generated_internal_id: undefined }), row({ 'Base Obligation Date': null }), row({ 'Award Amount': 0 })]),
    });
    expect(read).toEqual({ ok: true, contracts: [] });
  });

  it('says the source was not read, never an empty week', async () => {
    const failed = await fetchNewContracts(COMPANIES, { now, fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }) });
    expect(failed).toEqual({ ok: false });
    const thrown = await fetchNewContracts(COMPANIES, { now, fetchImpl: async () => { throw new Error('offline'); } });
    expect(thrown).toEqual({ ok: false });
  });
});

describe('plainDescription', () => {
  it('turns capitals into a sentence and keeps codes and short forms', () => {
    expect(plainDescription('OVERHAUL OF GEARBOXES FOR USCG MH-60T AIRCRAFT', undefined)).toBe('Overhaul of gearboxes for USCG MH-60T aircraft');
    expect(plainDescription('Built to order', undefined)).toBe('Built to order');
  });
  it('uses the product category when the text says nothing, and keeps one line', () => {
    expect(plainDescription('SEE THE STATEMENT OF WORK', 'SHIP REPAIR')).toBe('Ship repair');
    expect(plainDescription('', undefined)).toBe('No description on the record');
    expect(plainDescription(`Repair ${'and overhaul '.repeat(30)}`, undefined).length).toBeLessThanOrEqual(140);
  });
});

describe('store and read', () => {
  it('reports a refused write instead of counting it', async () => {
    const read = await fetchNewContracts(COMPANIES, { now, fetchImpl: reply([row()]) });
    const contracts = read.ok ? read.contracts : [];
    let written: Record<string, unknown>[] = [];
    const db = (error: unknown) => ({ from: () => ({ upsert: async (rows: Record<string, unknown>[]) => { written = rows; return { error }; } }) });
    expect(await storeNewContracts(db(null), contracts, now.toISOString())).toBe(1);
    expect(written[0]).toMatchObject({ kind: 'new_contract', amount_usd: 200_000_000, amount_text: '$200M', award_date: '2026-12-15' });
    expect(await storeNewContracts(db({ message: 'no column' }), contracts, now.toISOString())).toBeNull();
  });

  it('a failed read is unavailable, not a quiet week', async () => {
    const chain: Record<string, unknown> = {};
    for (const name of ['select', 'eq', 'gte', 'order']) chain[name] = () => chain;
    chain.limit = async () => ({ data: null, error: { message: 'x' } });
    expect(await readNewContracts({ from: () => chain }, now)).toEqual({ status: 'unavailable' });
    chain.limit = async () => ({ data: [], error: null });
    expect(await readNewContracts({ from: () => chain }, now)).toEqual({ status: 'unavailable' });
  });

  it('stores the record\'s own words and tidies them on read, with a short coverage line', async () => {
    const read = await fetchNewContracts(COMPANIES, { now, fetchImpl: reply([row()]) });
    expect(read.ok && read.contracts[0]!.description).toBe('OVERHAUL OF GEARBOXES FOR USCG MH-60T AIRCRAFT');
    const chain: Record<string, unknown> = {};
    for (const name of ['select', 'eq', 'gte', 'order']) chain[name] = () => chain;
    chain.limit = async () => ({ data: [{ id: 'new-1', amount_usd: 1, summary: 'SHIP REPAIR' }], error: null });
    const list = await readNewContracts({ from: () => chain }, now);
    expect(list.status === 'ok' && list.contracts[0]!.description).toBe('Ship repair');
    expect(list.status === 'ok' && list.coverageShort.length).toBeLessThanOrEqual(65);
  });
});
