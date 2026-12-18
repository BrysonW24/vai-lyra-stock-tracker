// @vitest-environment jsdom
/** Solo keeps the adds a reader confirmed in Ask in this browser, beside the lists they changed. */
import { afterEach, describe, expect, it } from 'vitest';
import { LOCAL_CHANGES_KEY, LOCAL_CHANGES_LIMIT, loadLocalChanges, markLocalChangeUndone, noteLocalChange, soloMadeChanges, undoSoloChange } from '@/lib/local-changes';
import { addLocalHolding, loadLocalHoldings } from '@/lib/local-portfolio';
import { addLocalWatchItem, loadLocalWatchlist } from '@/lib/local-watchlist';

const TRADES_KEY = 'lyra.trades.logs';

afterEach(() => window.localStorage.clear());

describe("Solo's changes Lyra made", () => {
  it('lists an Ask add while the name is there, with Undo', () => {
    addLocalWatchItem({ symbol: 'ADBE' });
    noteLocalChange({ kind: 'add_watchlist', symbol: 'adbe' });
    const [change] = soloMadeChanges();
    expect(change).toMatchObject({ kind: 'add_watchlist', symbol: 'ADBE', state: 'done' });
  });

  it('undoes an add: the name leaves the list it was added to, and the change stays, marked undone', () => {
    addLocalWatchItem({ symbol: 'ADBE' });
    addLocalWatchItem({ symbol: 'MSFT' });
    noteLocalChange({ kind: 'add_watchlist', symbol: 'ADBE' });
    expect(undoSoloChange(soloMadeChanges()[0]!)).toEqual({ ok: true });
    expect(loadLocalWatchlist().map((item) => item.symbol)).toEqual(['MSFT']);
    expect(soloMadeChanges()[0]).toMatchObject({ symbol: 'ADBE', state: 'undone' });
  });

  it('offers no Undo once the holding was removed or changed by hand', () => {
    addLocalHolding({ symbol: 'AAPL', quantity: 10, averageBuyPrice: 200 });
    noteLocalChange({ kind: 'add_portfolio', symbol: 'AAPL', quantity: 10, price: 200 });
    addLocalHolding({ symbol: 'AAPL', quantity: 15, averageBuyPrice: 200 });
    expect(soloMadeChanges()[0]).toMatchObject({ state: 'gone', why: "You've changed this holding since, so Lyra won't undo it." });
    expect(loadLocalHoldings()).toHaveLength(1);
  });

  it('lists trades confirmed in Ask from the device trade log, and not ones logged with the form', () => {
    window.localStorage.setItem(TRADES_KEY, JSON.stringify([
      { id: 'local-1', symbol: 'NVDA', side: 'buy', notional_value: 2404, quantity_delta: 20, fill_price: 120.2, cash_delta: -2404, status: 'applied', source: 'chat', created_at: '2026-12-08T09:52:00Z', undone_at: null },
      { id: 'local-2', symbol: 'AMD', side: 'buy', notional_value: 500, quantity_delta: 5, fill_price: 100, cash_delta: -500, status: 'applied', source: 'form', created_at: '2026-12-08T09:53:00Z', undone_at: null },
    ]));
    expect(soloMadeChanges().map((change) => change.id)).toEqual(['local-1']);
  });

  it('keeps the newest 50', () => {
    for (let i = 0; i < LOCAL_CHANGES_LIMIT + 5; i += 1) noteLocalChange({ kind: 'add_watchlist', symbol: `T${i}` });
    expect(loadLocalChanges()).toHaveLength(LOCAL_CHANGES_LIMIT);
  });

  it('marks only the newest open add of a name undone', () => {
    noteLocalChange({ kind: 'add_watchlist', symbol: 'ADBE' });
    noteLocalChange({ kind: 'add_watchlist', symbol: 'ADBE' });
    markLocalChangeUndone('add_watchlist', 'ADBE');
    expect(loadLocalChanges().filter((change) => change.undoneAt)).toHaveLength(1);
  });

  it('reads a damaged list as empty and skips rows it cannot trust', () => {
    window.localStorage.setItem(LOCAL_CHANGES_KEY, '{broken');
    expect(loadLocalChanges()).toEqual([]);
    window.localStorage.setItem(LOCAL_CHANGES_KEY, JSON.stringify([{ id: 'x', kind: 'turn_on_alerts', symbol: 'NVDA', at: '2026-12-08T09:00:00Z' }, { id: 'y', kind: 'add_watchlist', symbol: '<b>', at: '2026-12-08T09:00:00Z' }]));
    expect(loadLocalChanges()).toEqual([]);
  });
});
