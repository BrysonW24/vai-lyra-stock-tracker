import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';

const { read } = vi.hoisted(() => ({ read: vi.fn(async () => ({})) }));
vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: read }));

import { POST } from '../route';

describe('dividends and splits by ticker', () => {
  it('never asks about a retired symbol', async () => {
    // ANSS is retired by hand, so this holds with no database.
    await POST(new NextRequest('http://localhost/api/holdings/actions', { method: 'POST', body: JSON.stringify({ symbols: ['ANSS', 'MSFT'] }) }));
    expect(read).toHaveBeenCalledWith(['MSFT']);
  });
});
