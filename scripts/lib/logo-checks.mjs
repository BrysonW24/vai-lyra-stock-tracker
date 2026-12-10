// The checks fetch-ticker-logos.mjs applies before anything from the network is written to public/.
export const LOGO_HOSTS = ['static2.finnhub.io'];
export const MAX_LOGO_BYTES = 200 * 1024;
const TICKER_RE = /^[A-Z0-9.-]{1,10}$/;

/** A ticker safe to use in a file name: no slash, no "..", 1-10 of A-Z 0-9 . -. */
export function validTicker(t) {
  return typeof t === 'string' && TICKER_RE.test(t) && !t.includes('..') && !t.startsWith('.');
}

/** An https URL on an allow-listed logo host, else null. */
export function allowedLogoUrl(raw, hosts = LOGO_HOSTS) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.username && !u.password && hosts.includes(u.hostname) ? u : null;
  } catch {
    return null;
  }
}

/** 'png' | 'jpg' | 'webp' when the content-type AND the leading bytes agree on a raster image, else null (SVG is never accepted). */
export function rasterKind(contentType, bytes) {
  const type = String(contentType ?? '').split(';')[0].trim().toLowerCase();
  const b = Buffer.from(bytes);
  const png = b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpg = b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const webp = b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP';
  if (type === 'image/png' && png) return 'png';
  if (type === 'image/jpeg' && jpg) return 'jpg';
  if (type === 'image/webp' && webp) return 'webp';
  return null;
}

/** The whole decision for one downloaded logo: { ok, ext } or { ok: false, why }. */
export function judgeLogo(contentType, bytes) {
  if (bytes.byteLength > MAX_LOGO_BYTES) return { ok: false, why: 'over 200 KB' };
  const ext = rasterKind(contentType, bytes);
  return ext ? { ok: true, ext } : { ok: false, why: 'not a png, jpeg or webp image' };
}

/**
 * The body of a response as a Buffer, or null once it passes `max` bytes: Content-Length is checked first,
 * then the stream is counted and cancelled at the limit, so an oversized or endless body is never held.
 */
export async function readLimited(res, max = MAX_LOGO_BYTES) {
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!res.body) {
    const all = Buffer.from(await res.arrayBuffer());
    return all.byteLength > max ? null : all;
  }
  const chunks = [];
  let total = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
