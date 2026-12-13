/**
 * The PII scrub every string passes through before it leaves for Langfuse: emails, phone numbers,
 * account ids and secrets are replaced with a placeholder. Always on, whatever the content gate says.
 *
 * workers/stock_scanner/langfuse_trace.py carries the same patterns in the same order, and
 * contracts/langfuse/trace-shape.json pins both languages to the same answers. Change one and the
 * contract test for the other goes red.
 *
 * The patterns are ASCII-only on purpose (JavaScript's \d and \w are ASCII; Python compiles with
 * re.ASCII), so a digit or a letter means the same thing on both sides.
 */

const SECRET = /\b(?:sk|pk|gsk|xai|rk)[-_][A-Za-z0-9_-]{16,}/g;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const UUID = /\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/g;
const KEYED_ID = /\b((?:chat|user|account|reader|subscriber|customer)[_ -]?id)(\s*[:=]\s*)["']?[A-Za-z0-9_-]+["']?/gi;
// A phone number starts with +, a trunk 0 or a bracketed area code, and has 9 to 15 digits. Plain
// figures (a market cap, a date, a volume) start with neither, so they are left alone.
const PHONE = /(?<![\w+])(?:\+\d|\(0\d\)|0\d)[\d \-()]{6,18}\d(?!\w)/g;

/** Metadata keys that name a person or their account: dropped, never sent. */
const PERSONAL_KEY =
  /^(?:.*[_-])?(?:e-?mail|phone|mobile|ip|ip_?address|user_?id|account_?id|chat_?id|reader_?id|subscriber_?id|customer_?id|(?:first|last|full|display)_?name)$/i;

const digitCount = (text: string): number => {
  let n = 0;
  for (const ch of text) if (ch >= '0' && ch <= '9') n += 1;
  return n;
};

/** Truncates by code points (not UTF-16 units), so Python and TypeScript cut in the same place. */
export function truncate(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max).join('')}...` : text;
}

/** Replace every email, phone number, account id and secret in `text`, then cap its length. */
export function scrubText(text: string, max = 8_000): string {
  const scrubbed = text
    .replace(SECRET, '[secret]')
    .replace(BEARER, '[secret]')
    .replace(EMAIL, '[email]')
    .replace(UUID, '[id]')
    .replace(KEYED_ID, '$1$2[id]')
    .replace(PHONE, (match) => {
      const digits = digitCount(match);
      return digits >= 9 && digits <= 15 ? '[phone]' : match;
    });
  return truncate(scrubbed, max);
}

export type MetadataValue = string | number | boolean | null | undefined;

const SAFE_KEY = /^[a-z][a-z0-9_]{0,39}$/;
const MAX_METADATA_KEYS = 20;

/**
 * Caller metadata made safe to send: keys that name a person are dropped, keys must be short
 * snake_case (no prototype tricks), strings are scrubbed and capped at 200 characters, numbers must be
 * finite, anything else is dropped. Every value is returned as a string, the only type Langfuse
 * keeps filterable. Keys come back sorted so both languages emit the same order.
 */
export function scrubMetadata(metadata: Record<string, MetadataValue> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!metadata || typeof metadata !== 'object') return out;
  const keys = Object.keys(metadata).sort();
  for (const key of keys) {
    if (Object.keys(out).length >= MAX_METADATA_KEYS) break;
    if (!SAFE_KEY.test(key) || PERSONAL_KEY.test(key)) continue;
    const value = metadata[key];
    if (typeof value === 'string') out[key] = scrubText(value, 200);
    else if (typeof value === 'boolean') out[key] = value ? 'true' : 'false';
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = formatNumber(value);
  }
  return out;
}

/**
 * A number as text, the same in both languages: up to 8 decimals, trailing zeros removed. Python's
 * repr and JavaScript's String disagree on 0.0, 1e-05 and the like; this does not.
 */
export function formatNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  const fixed = value.toFixed(8).replace(/0+$/, '').replace(/\.$/, '');
  return fixed === '-0' ? '0' : fixed;
}
