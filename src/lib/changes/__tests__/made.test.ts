/** What Changes Lyra made lists, and when it offers Undo. */
import { describe, expect, it } from 'vitest';
import { buildChanges, changeFigures, changeTitle, undoParts, type AddRecord, type TargetNow, type TradeRecord } from '../made';

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 8, 10, 0) + minutes * 60_000).toISOString();

const add = (over: Partial<AddRecord> = {}): AddRecord => ({
  id: 'c1', kind: 'add_watchlist', symbol: 'ADBE', quantity: null, price: null, target: 'w1', at: at(0), undoneAt: null, ...over,
});
const trade = (over: Partial<TradeRecord> = {}): TradeRecord => ({
  id: 't1', symbol: 'NVDA', quantity_delta: 20, fill_price: 120.2, status: 'applied', source: 'chat', created_at: at(5), ...over,
});
const targets = (entries: Array<[string, TargetNow]>) => new Map(entries);

describe('the changes Lyra made', () => {
  it('lists only trades confirmed in Ask, never ones logged with the form', () => {
    const list = buildChanges({ adds: [], trades: [trade(), trade({ id: 't2', source: 'form' })], targets: targets([]) });
    expect(list.map((change) => change.id)).toEqual(['t1']);
    expect(changeTitle(list[0]!)).toBe('Logged: bought 20 NVDA at US$120.20');
  });

  it('names a sale confirmed in Ask as sold, never as bought', () => {
    const [sold] = buildChanges({ adds: [], trades: [trade({ quantity_delta: -4 })], targets: targets([]) });
    expect(changeTitle(sold!)).toBe('Logged: sold 4 NVDA at US$120.20');
    expect(sold).toMatchObject({ shares: 4, sold: true });
  });

  it('says when the currency of a trade is not known, and shows no sign', () => {
    const [old] = buildChanges({ adds: [], trades: [trade({ symbol: 'BHP.AX', currency: 'unknown' })], targets: targets([]) });
    expect(changeTitle(old!)).toBe('Logged: bought 20 BHP.AX at 120.20 (currency unknown)');
  });

  it('puts the newest change first, adds and trades together', () => {
    const list = buildChanges({
      adds: [add({ at: at(10) })],
      trades: [trade({ created_at: at(5) }), trade({ id: 't2', created_at: at(20) })],
      targets: targets([['w1', { active: true, addedAt: at(10) }]]),
    });
    expect(list.map((change) => change.id)).toEqual(['t2', 'c1', 't1']);
  });

  it('keeps an undone change in the list, marked undone', () => {
    const list = buildChanges({
      adds: [add({ undoneAt: at(3) })],
      trades: [trade({ status: 'undone' })],
      targets: targets([]),
    });
    expect(list.map((change) => change.state)).toEqual(['undone', 'undone']);
  });

  it('offers Undo on an add whose name is still there', () => {
    const [change] = buildChanges({ adds: [add()], trades: [], targets: targets([['w1', { active: true, addedAt: at(0) }]]) });
    expect(change).toMatchObject({ state: 'done', why: null });
  });

  it('says why when the name was removed another way', () => {
    const [watch] = buildChanges({ adds: [add()], trades: [], targets: targets([['w1', { active: false, addedAt: at(0) }]]) });
    expect(watch).toMatchObject({ state: 'gone', why: 'ADBE is no longer on your watchlist.' });
    const [held] = buildChanges({ adds: [add({ kind: 'add_portfolio', target: 'p1', quantity: 10, price: 400 })], trades: [], targets: targets([]) });
    expect(held).toMatchObject({ state: 'gone', why: 'ADBE is no longer in your portfolio.' });
  });

  it('will not undo a holding the reader has changed since', () => {
    const [change] = buildChanges({
      adds: [add({ kind: 'add_portfolio', target: 'p1', quantity: 10, price: 400 })],
      trades: [],
      targets: targets([['p1', { active: true, quantity: 12, price: 400 }]]),
    });
    expect(change).toMatchObject({ state: 'gone', why: "You've changed this holding since, so Lyra won't undo it." });
  });

  it('will not undo a watch the reader added again by hand later', () => {
    const [change] = buildChanges({ adds: [add()], trades: [], targets: targets([['w1', { active: true, addedAt: at(90) }]]) });
    expect(change).toMatchObject({ state: 'gone', why: "You added ADBE again since, so this change can't be undone." });
  });

  it('offers Undo only on the newest change to the same name', () => {
    const list = buildChanges({
      adds: [add({ id: 'old', at: at(0) }), add({ id: 'new', at: at(60) })],
      trades: [],
      targets: targets([['w1', { active: true, addedAt: at(60) }]]),
    });
    expect(list.map((change) => [change.id, change.state])).toEqual([['new', 'done'], ['old', 'gone']]);
    expect(list[1]!.why).toBe('You added ADBE again since, so only the newer change can be undone.');
  });

  it('says in plain words what each Undo puts back', () => {
    const [watch] = buildChanges({ adds: [add()], trades: [], targets: targets([['w1', { active: true }]]) });
    expect(undoParts(watch!)).toEqual(['ADBE comes off your watchlist.', 'Its price level and note go with it.']);
    const [held] = buildChanges({
      adds: [add({ kind: 'add_portfolio', symbol: 'MSFT', target: 'p1', quantity: 10, price: 400 })],
      trades: [],
      targets: targets([['p1', { active: true, quantity: 10, price: 400 }]]),
    });
    expect(changeTitle(held!)).toBe('Added MSFT to your portfolio');
    expect(changeFigures(held!)).toBe('10 at US$400.00');
    expect(undoParts(held!)).toEqual(['MSFT comes off your portfolio: 10 at US$400.00.']);
    const [bought] = buildChanges({ adds: [], trades: [trade()], targets: targets([]) });
    expect(undoParts(bought!)).toBeNull();
  });
});
