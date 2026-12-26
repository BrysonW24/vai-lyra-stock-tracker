// @vitest-environment jsdom
/** What any screen that takes a broker file can rely on: nothing is saved before the reader says so, and a failure loses nothing. */
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const configured = vi.hoisted(() => ({ value: false }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => configured.value,
}));
vi.mock('@/lib/request-holding-actions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/request-holding-actions')>()),
  requestHoldingActions: async () => ({}),
}));

import { useBrokerFile } from '@/components/portfolio/use-broker-file';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';

// Made-up trades, in the columns a CommSec file has.
const TRADES = [
  'Date,Reference,Type,Code,Quantity,Unit Price,Brokerage',
  '03/02/2026,N1,B,CBA,10,100,10',
  '04/02/2026,N2,B,BHP,20,40,10',
].join('\n');
const files = (text: string, size = text.length) => [{ name: 'trades.csv', size, text: async () => text }] as unknown as FileList;
const onDevice = () => loadLocalHoldings().map(({ symbol, quantity }) => [symbol, quantity]);

const posted: Array<{ holdings: Array<{ symbol: string }> }> = [];
let answer: object = { ok: true };

beforeEach(() => {
  configured.value = false;
  window.localStorage.clear();
  posted.length = 0;
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    posted.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify(answer));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function opened(onSaved = vi.fn()) {
  const hook = renderHook(() => useBrokerFile({ held: [], onSaved }));
  await act(() => hook.result.current.read(files(TRADES)));
  await waitFor(() => expect([...hook.result.current.byName.keys()]).toEqual(['CBA.AX', 'BHP.AX']));
  return { ...hook, onSaved };
}

describe('a broker file', () => {
  it('is only read until it is saved, and then only the ticked shares are', async () => {
    const { result, onSaved } = await opened();
    expect(onDevice()).toEqual([]);
    act(() => result.current.tick('BHP.AX'));
    expect(onDevice()).toEqual([]);
    expect(onSaved).not.toHaveBeenCalled();
    await act(() => result.current.save());
    expect(onDevice()).toEqual([['CBA.AX', 10]]);
    expect(result.current.outcome).toMatchObject({ saved: 1, failed: [] });
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('with every share unticked waits, and saves nothing', async () => {
    const { result, onSaved } = await opened();
    act(() => result.current.tickAll());
    expect(result.current.wait).toEqual({ kind: 'untick' });
    await act(() => result.current.save());
    expect(onDevice()).toEqual([]);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('that is too large says so, and leaves the holdings already there', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 3, averageBuyPrice: 100 }]);
    const { result } = renderHook(() => useBrokerFile({ held: [{ symbol: 'NVDA', quantity: 3 }] }));
    await act(() => result.current.read(files(TRADES, 1_000_001)));
    expect(result.current.trouble).toEqual({ kind: 'large', file: 'trades.csv' });
    expect(result.current.parsed).toBeNull();
    expect(result.current.reading).toBe(false);
    expect(onDevice()).toEqual([['NVDA', 3]]);
  });

  it('the account refused keeps its rows on screen to try again', async () => {
    configured.value = true;
    answer = { ok: false, error: 'Not now.' };
    const { result, onSaved } = await opened();
    expect(posted).toEqual([]);
    await act(() => result.current.save());
    expect(result.current.trouble).toEqual({ kind: 'refused', why: 'Not now.' });
    expect([...result.current.byName.keys()]).toEqual(['CBA.AX', 'BHP.AX']);
    expect(onSaved).not.toHaveBeenCalled();
    answer = { ok: true, held: [], failed: [] };
    await act(() => result.current.save());
    expect(posted.at(-1)?.holdings.map(({ symbol }) => symbol)).toEqual(['CBA.AX', 'BHP.AX']);
    expect(result.current.outcome).toMatchObject({ saved: 2 });
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});
