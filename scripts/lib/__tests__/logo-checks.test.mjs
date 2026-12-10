import { describe, expect, it } from 'vitest';
import { allowedLogoUrl, judgeLogo, readLimited, validTicker, MAX_LOGO_BYTES } from '../logo-checks.mjs';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(4)]);

describe('logo URL', () => {
  it('allows https on the provider host only', () => {
    expect(allowedLogoUrl('https://static2.finnhub.io/file/x.png')).not.toBeNull();
    expect(allowedLogoUrl('http://static2.finnhub.io/x.png')).toBeNull();
    expect(allowedLogoUrl('https://evil.example/x.png')).toBeNull();
    expect(allowedLogoUrl('https://static2.finnhub.io.evil.example/x.png')).toBeNull();
    expect(allowedLogoUrl('https://user:pw@static2.finnhub.io/x.png')).toBeNull();
    expect(allowedLogoUrl('not a url')).toBeNull();
  });
});

describe('logo bytes', () => {
  it('accepts a raster image whose type and magic bytes agree', () => {
    expect(judgeLogo('image/png', PNG)).toEqual({ ok: true, ext: 'png' });
    expect(judgeLogo('image/jpeg; charset=x', JPG)).toEqual({ ok: true, ext: 'jpg' });
    expect(judgeLogo('image/webp', WEBP)).toEqual({ ok: true, ext: 'webp' });
  });
  it('refuses svg, html, a mismatched type and an oversize file', () => {
    expect(judgeLogo('image/svg+xml', Buffer.from('<svg onload="x()"></svg>')).ok).toBe(false);
    expect(judgeLogo('image/png', Buffer.from('<html><script>x()</script></html>')).ok).toBe(false);
    expect(judgeLogo('image/png', JPG).ok).toBe(false);
    expect(judgeLogo('text/html', PNG).ok).toBe(false);
    expect(judgeLogo('image/png', Buffer.concat([PNG, Buffer.alloc(MAX_LOGO_BYTES)])).ok).toBe(false);
  });
});

describe('--tickers', () => {
  it('takes plain symbols and nothing that walks a path', () => {
    for (const ok of ['NVDA', 'BRK.B', 'RDS-A']) expect(validTicker(ok)).toBe(true);
    for (const bad of ['../x', 'a/b', '..', 'nvda', '', 'TOOLONGSYMBOL1', '.env']) expect(validTicker(bad)).toBe(false);
  });
});

describe('readLimited', () => {
  it('returns the body when it is within the limit', async () => {
    const got = await readLimited(new Response(PNG), MAX_LOGO_BYTES);
    expect(got?.equals(PNG)).toBe(true);
  });
  it('refuses on a Content-Length over the limit without reading', async () => {
    const res = new Response(PNG, { headers: { 'content-length': String(MAX_LOGO_BYTES + 1) } });
    expect(await readLimited(res, MAX_LOGO_BYTES)).toBeNull();
  });
  it('stops a streaming body that passes the limit with no Content-Length', async () => {
    let pulls = 0;
    const stream = new ReadableStream({
      pull(controller) {
        pulls += 1;
        controller.enqueue(new Uint8Array(64 * 1024));
      },
    });
    expect(await readLimited(new Response(stream), MAX_LOGO_BYTES)).toBeNull();
    expect(pulls).toBeLessThan(10);
  });
});
