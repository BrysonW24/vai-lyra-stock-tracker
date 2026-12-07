import { describe, expect, it, vi } from 'vitest';
import { fxRate, tradingCurrency } from '@/lib/fx';
import { describeHolding } from '@/lib/world/fetch';

vi.mock('@/lib/world/fetch', () => ({ describeHolding: vi.fn() }));

const NOW = Date.parse('2026-12-07T03:00:00Z');
const quote = (last: number, session: string) => vi.mocked(describeHolding).mockResolvedValue({ last, session } as never);

describe('tradingCurrency', () => {
  it('names US and ASX listings and refuses to guess the rest', () => {
    expect(tradingCurrency('NVDA')).toBe('USD');
    expect(tradingCurrency('BRK-B')).toBe('USD');
    expect(tradingCurrency('cba.ax')).toBe('AUD');
    expect(tradingCurrency('VOD.L')).toBeNull();
  });
});

describe('fxRate', () => {
  it('reads the pair, rounds to four places and dates it', async () => {
    quote(1.523456, '2026-12-04');
    expect(await fxRate('USD', 'AUD', NOW)).toEqual({ rate: 1.5235, from: 'USD', to: 'AUD', session: '2026-12-04' });
    expect(vi.mocked(describeHolding).mock.calls[0][0]).toBe('USDAUD=X');
  });

  it('gives nothing for an old, missing or malformed rate', async () => {
    quote(1.52, '2026-11-20');
    expect(await fxRate('USD', 'AUD', NOW)).toBeNull();
    vi.mocked(describeHolding).mockResolvedValue(null);
    expect(await fxRate('USD', 'AUD', NOW)).toBeNull();
    expect(await fxRate('USD', 'A$', NOW)).toBeNull();
  });
});
