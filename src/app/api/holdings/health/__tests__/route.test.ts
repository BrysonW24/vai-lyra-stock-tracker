import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ kept: vi.fn(), refresh: vi.fn(), later: [] as Array<() => unknown> }));
vi.mock('next/server', async (original) => ({ ...(await original<typeof import('next/server')>()), after: (task: () => unknown) => void mocks.later.push(task) }));
vi.mock('@/lib/sec/read', () => ({ keptCompanies: mocks.kept, refreshCompanies: mocks.refresh }));

import { POST } from '../route';

const ask = (symbols: string[]) => POST(new NextRequest('http://lyra.test/api/holdings/health', { method: 'POST', body: JSON.stringify({ symbols }) }));

beforeEach(() => {
  mocks.later.length = 0;
  mocks.kept.mockReset().mockImplementation(async (symbols: string[]) => Object.fromEntries(symbols.map((symbol) => [symbol, symbol.endsWith('.AX') ? null : undefined])));
  mocks.refresh.mockReset().mockResolvedValue(undefined);
});

describe('health checks by ticker', () => {
  it('answers from what is kept, and reads the missing ones only afterwards', async () => {
    const response = await ask(['MSFT', 'CBA.AX']);
    expect(await response.json()).toEqual({ health: { MSFT: { words: 'Accounts not read yet' }, 'CBA.AX': { words: 'No checks for ASX shares yet' } } });
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(mocks.refresh).not.toHaveBeenCalled();
    await mocks.later[0]!();
    expect(mocks.refresh).toHaveBeenCalledWith(['MSFT', 'CBA.AX']);
  });

  it('never asks about a retired symbol', async () => {
    // ANSS is retired by hand, so this holds with no database.
    expect(await (await ask(['ANSS', 'MSFT'])).json()).toEqual({ health: { MSFT: { words: 'Accounts not read yet' } } });
    expect(mocks.kept).toHaveBeenCalledWith(['MSFT']);
  });
});
