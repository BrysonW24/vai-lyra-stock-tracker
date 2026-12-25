import { describe, expect, it } from 'vitest';
import { contractCoverage, readContractCoverage, shownContracts, SMALL_CONTRACTS_CHECKED } from '@/lib/small-contracts';

const URL = 'https://www.usaspending.gov/award/ONE';
const row = (kind: string, tickers: string[], source_url = URL) => ({ kind, tickers, source_url });

describe('the contracts small companies won', () => {
  it('are on no screen until the first night is checked by hand', async () => {
    expect(SMALL_CONTRACTS_CHECKED).toBe(false);
    expect(shownContracts([row('small_contract', ['OMCL']), row('new_contract', ['LMT'])])).toEqual([row('new_contract', ['LMT'])]);
    expect(await readContractCoverage(async () => { throw new Error('asked'); })).toBeNull();
  });

  it('are listed once when they are also among the largest', () => {
    expect(shownContracts([row('small_contract', ['OMCL']), row('new_contract', ['omcl'])], true)).toEqual([row('new_contract', ['omcl'])]);
  });

  it('stay when the row among the largest names two companies, none, or another one', () => {
    for (const tickers of [['OMCL', 'KELYA'], [], ['KELYA']]) {
      expect(shownContracts([row('small_contract', ['OMCL']), row('new_contract', tickers)], true)).toContainEqual(row('small_contract', ['OMCL']));
    }
  });
});

describe('what the page says they cover', () => {
  const run = (weeks: unknown, over: object = {}) => ({ finished_at: '2026-12-26T22:40:00Z', payload: { wanted: 2000, weeks }, ...over });
  const week = (to: string, read: number, whole: boolean) => ({ from: '2026-12-19', to, read, whole });

  it('names the list, its source and the Sydney day it was read', () => {
    const said = contractCoverage(run([week('2026-12-26', 2000, true), week('2026-09-27', 2000, true)]));
    expect(said.slice(0, 2)).toEqual(['From the 2,000 largest contracts signed that week.', 'Source: USAspending, read Sun 27 Dec.']);
    expect(said[2]).toContain('cannot be matched safely');
  });

  it('says how far a part read got, and never that it read them all', () => {
    const said = contractCoverage(run([week('2026-12-26', 2000, true), week('2026-09-27', 800, false)])).join(' ');
    expect(said).toMatch(/Only 800 of the 2,000 largest contracts were read for the week to Sun 27 Sept?\./);
    expect(said).not.toContain('From the 2,000 largest');
    expect(contractCoverage(run([week('2026-12-26', 0, false)])).join(' ')).toContain('Only 0 of the 2,000');
  });

  it('reads the last run that ended, and says so when it cannot', async () => {
    const asked: unknown[][] = [];
    const db = (answer: object) => {
      const query: Record<string, unknown> = { then: (done: (value: object) => void) => done(answer) };
      for (const step of ['select', 'eq', 'not', 'order', 'limit']) query[step] = (...args: unknown[]) => (asked.push([step, ...args]), query);
      return async () => ({ from: () => query });
    };
    expect((await readContractCoverage(db({ data: [run([week('2026-12-26', 2000, true)])], error: null }), true))![0]).toContain('From the 2,000 largest');
    expect(asked).toContainEqual(['eq', 'job_name', 'small_contracts']);
    expect(asked).toContainEqual(['not', 'finished_at', 'is', null]);
    for (const failing of [db({ data: null, error: { message: 'down' } }), db({ data: [], error: null }), async () => { throw new Error('down'); }]) {
      expect((await readContractCoverage(failing, true))![0]).toContain('could not check');
    }
    expect(await readContractCoverage(async () => null, true)).toBeNull();
  });

  it('claims no number when the record is missing or broken', () => {
    for (const broken of [null, run([]), run([null]), run([{ to: 'soon', read: 1, whole: true }]), run([week('2026-12-26', 2000, true)], { finished_at: null }), run(undefined)]) {
      const said = contractCoverage(broken).join(' ');
      expect(said).toContain('could not check');
      expect(said).not.toMatch(/\d/);
    }
  });
});
