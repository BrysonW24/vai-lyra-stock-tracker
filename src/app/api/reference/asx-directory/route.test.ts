import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { signatureHeader, SIGNATURE_HEADER } from '@/lib/updates/publish-auth';

const source = vi.hoisted(() => ({ enabled: vi.fn(), directory: vi.fn() }));
vi.mock('@/lib/market/eodhd-asx', () => ({
  asxFeedEnabled: source.enabled,
  readAsxDirectory: source.directory,
}));

import { GET } from './route';

const SECRET = 'reference-directory-fixture-secret-32-chars';
const URL = 'https://app.example/api/reference/asx-directory';
const SIGNED_PURPOSE = 'GET /api/reference/asx-directory';
const listing = { symbol: 'BHP.AX', name: 'BHP Group', exchange: 'ASX', currency: 'AUD' };

function request(header?: string): NextRequest {
  return new NextRequest(URL, { headers: header ? { [SIGNATURE_HEADER]: header } : {} });
}

beforeEach(() => {
  vi.stubEnv('UPDATES_PUBLISH_SECRET', SECRET);
  source.enabled.mockReset().mockReturnValue(true);
  source.directory.mockReset().mockResolvedValue([listing]);
});
afterEach(() => vi.unstubAllEnvs());

it('rejects unsigned and stale calls before the metered directory read', async () => {
  expect((await GET(request())).status).toBe(401);
  expect((await GET(request(signatureHeader(SECRET, 1_700_000_000, SIGNED_PURPOSE)))).status).toBe(401);
  expect((await GET(request(signatureHeader(SECRET, Math.floor(Date.now() / 1000), '')))).status).toBe(401);
  expect((await GET(request(signatureHeader(SECRET, Math.floor(Date.now() / 1000), 'GET /api/updates/publish')))).status).toBe(401);
  expect(source.directory).not.toHaveBeenCalled();
});

it('returns only the existing cached directory to a current signed service call', async () => {
  const response = await GET(request(signatureHeader(SECRET, Math.floor(Date.now() / 1000), SIGNED_PURPOSE)));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.json()).toEqual({ ok: true, status: 'ready', stocks: [listing] });
  expect(source.directory).toHaveBeenCalledOnce();
});

it('keeps the feed off and old rows untouched when disabled or unavailable', async () => {
  const signed = () => request(signatureHeader(SECRET, Math.floor(Date.now() / 1000), SIGNED_PURPOSE));
  source.enabled.mockReturnValueOnce(false);
  expect(await (await GET(signed())).json()).toEqual({ ok: true, status: 'disabled', stocks: [] });
  expect(source.directory).not.toHaveBeenCalled();
  source.directory.mockResolvedValueOnce([]);
  expect((await GET(signed())).status).toBe(503);
  source.directory.mockRejectedValueOnce(new Error('provider URL with key'));
  const failed = await GET(signed());
  expect(failed.status).toBe(503);
  expect(JSON.stringify(await failed.json())).not.toContain('provider URL');
});

it('refuses an oversized directory instead of truncating it into a partial exchange', async () => {
  source.directory.mockResolvedValueOnce(Array.from({ length: 5001 }, () => listing));
  expect((await GET(request(signatureHeader(SECRET, Math.floor(Date.now() / 1000), SIGNED_PURPOSE)))).status).toBe(503);
});
