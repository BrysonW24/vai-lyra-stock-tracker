import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from './route';
import { readAsxDirectory, readAsxQuote } from '@/lib/market/eodhd-asx';
import { sendTelegramMessage } from '@/lib/notifications/telegram';
vi.mock('@/lib/market/eodhd-asx', () => ({ readAsxDirectory: vi.fn(), readAsxQuote: vi.fn() }));
vi.mock('@/lib/notifications/telegram', () => ({ sendTelegramMessage: vi.fn() }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
const secret = 'x'.repeat(40);
const req = (token: string) =>
  new Request('https://example.test/api/notifications/briefings', { headers: { authorization: 'Bearer ' + token } });
describe('production cron', () => {
  it('never runs on preview or on missing or incorrect credentials', async () => {
    vi.stubEnv('CRON_SECRET', secret);
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect((await GET(req(secret))).status).toBe(401);
    vi.stubEnv('VERCEL_ENV', 'production');
    expect((await GET(req(''))).status).toBe(401);
    expect((await POST(req('y'.repeat(40)))).status).toBe(401);
    expect(readAsxDirectory).not.toHaveBeenCalled();
    expect(sendTelegramMessage).not.toHaveBeenCalled();
  });
  it('checks the bounded private ASX feed without a message or returning prices', async () => {
    vi.stubEnv('CRON_SECRET', secret);
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.mocked(readAsxDirectory).mockResolvedValue([{ symbol: 'NXT.AX', name: 'NEXTDC', currency: 'AUD', exchange: 'ASX' }]);
    vi.mocked(readAsxQuote).mockImplementation(async (symbol) => ({
      valid: true,
      symbol,
      name: symbol,
      price: 23,
      currency: 'AUD',
      exchange: 'ASX',
      sessionDate: '2026-12-15',
      changePercent: null,
    }));
    const check = await POST(req(secret));
    expect(await check.json()).toEqual({ count: 2, sessions: ['2026-12-15', '2026-12-15'] });
    expect(sendTelegramMessage).not.toHaveBeenCalled();
  });
});
