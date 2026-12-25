/** The remaining routes that take a body: the biggest real request goes through, and an oversized one stops part way with nothing done. */
import { createHmac } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({ touched: 0, service: null as unknown }));
const touch = <T,>(answer: T) => (app.touched++, answer);

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => touch(null),
  createSupabaseServiceClient: () => touch(app.service),
  getSessionUser: async () => null,
}));
vi.mock('@/app/api/signals/[symbol]/route', () => ({ GET: async () => touch(Response.json({ ok: true })) }));
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote: async () => touch({ valid: true }) }));
vi.mock('@/lib/cache', async (actual) => ({ ...(await actual<object>()), cacheGet: async () => touch({ dates: [], closes: [] }) }));
vi.mock('@/lib/feedback', async (actual) => ({ ...(await actual<object>()), deliverFeedback: async () => touch({ filed: true, issue: null, unsure: false }) }));
vi.mock('@/lib/feedback/mine', async (actual) => ({ ...(await actual<object>()), signedInReader: async () => touch(null) }));
vi.mock('@/lib/subscribe-server', async (actual) => ({ ...(await actual<object>()), subscribeAvailability: () => touch({ telegram: false, email: false }) }));
vi.mock('@/lib/notifications/dispatch', async (actual) => ({
  ...(await actual<object>()),
  dispatchNotificationEvent: async () => touch({ ok: true }),
  sweepNotifications: async () => touch({ usersSwept: 0, released: 0, retried: 0, errors: [] }),
}));
vi.mock('@/lib/notifications/whatsapp', async (actual) => ({ ...(await actual<object>()), sendWhatsAppMessage: async () => touch({ ok: true }) }));
vi.mock('@/lib/updates/store', async (actual) => ({ ...(await actual<object>()), updatesAvailable: () => true }));
vi.mock('@/lib/circle/store', async (actual) => ({ ...(await actual<object>()), circleStoreConfigured: () => true }));

import { POST as explain } from '@/app/api/ai/explain-signal/route';
import { POST as actions } from '@/app/api/holdings/actions/route';
import { POST as closes } from '@/app/api/holdings/closes/route';
import { POST as activation } from '@/app/api/activation/route';
import { POST as broadcast } from '@/app/api/circle/broadcast/route';
import { DELETE as removeFeedback } from '@/app/api/feedback/mine/route';
import { POST as feedback } from '@/app/api/feedback/route';
import { POST as interaction } from '@/app/api/interaction/route';
import { POST as dispatch } from '@/app/api/notifications/dispatch/route';
import { POST as engaged } from '@/app/api/notifications/engaged/route';
import { PUT as savePlan } from '@/app/api/portfolio/plans/route';
import { POST as signals } from '@/app/api/signals/route';
import { POST as subscribe } from '@/app/api/subscribe/route';
import { POST as lookup } from '@/app/api/ticker-lookup/route';
import { POST as prices } from '@/app/api/trades/prices/route';
import { DELETE as removeReason, POST as saveReason } from '@/app/api/trades/reasons/route';
import { POST as publish } from '@/app/api/updates/publish/route';
import { POST as whatsapp } from '@/app/api/webhooks/whatsapp/route';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { SETTINGS_SAVE_BYTES } from '@/lib/api/body';
import { readTextCapped, readTextWithin } from '@/lib/api/size-limit';
import { resetRateLimits } from '@/lib/ratelimit';
import { SUBSCRIBE_TOPICS } from '@/lib/subscribe';
import { SIGNATURE_HEADER, signatureHeader } from '@/lib/updates/publish-auth';

const SECRET = 'a-made-up-secret-of-over-32-characters';
/** Three bytes a character, as Chinese and Japanese are. */
const heavy = (count: number) => '株'.repeat(count);
const uuid = '0f8fad5b-d9cb-469f-a165-70867728950e';

const ask = (method: string, body: BodyInit, headers: Record<string, string> = {}) =>
  new NextRequest('http://lyra.test/api/send', { method, body, headers, ...(body instanceof ReadableStream ? { duplex: 'half' as const } : {}) });

/** Sent in pieces of a thousand bytes with no length, so only counting can stop it. */
function pieces(count: number) {
  const state = { sent: 0 };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (state.sent >= count) return controller.close();
      state.sent++;
      controller.enqueue(new Uint8Array(1_000).fill(0x20));
    },
  });
  return { state, body };
}

beforeEach(() => {
  Object.assign(app, { touched: 0, service: null });
  resetRateLimits();
  for (const name of ['UPSTASH_REDIS_REST_URL', 'KV_REST_API_URL', 'GITHUB_FEEDBACK_TOKEN', 'GITHUB_FEEDBACK_REPO']) vi.stubEnv(name, '');
  vi.stubEnv('UPDATES_PUBLISH_SECRET', SECRET);
  vi.stubEnv('NOTIFICATION_DISPATCH_SECRET', SECRET);
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'made-up');
  vi.stubGlobal('fetch', async () => { throw new Error('nothing here may reach the network'); });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const DISPATCH = 256 * 1024;
const small = SETTINGS_SAVE_BYTES;
const routes = [
  { name: 'activation', send: activation, method: 'POST', limit: small, status: 200, words: 'That is too much to send at once, so nothing was kept.',
    biggest: { event: 'onboarding_finished', step: 12, path: 'p'.repeat(40) } },
  { name: 'signals', send: signals, method: 'POST', limit: small, status: 200, words: 'That is too long to be a ticker.', biggest: { symbol: 'LONGCODE1.AX' } },
  { name: 'ticker lookup', send: lookup, method: 'POST', limit: small, status: 200, words: 'That is too long to be a ticker.', biggest: { symbol: 'ASX:LONGCODE1' } },
  { name: 'trade prices', send: prices, method: 'POST', limit: small, status: 200, words: 'That is too long to be a ticker.', biggest: { symbol: 'LONGCODE1.AX' } },
  { name: 'a trade reason', send: saveReason, method: 'POST', limit: small, status: 200, words: 'That is too much to save at once, so nothing was saved.',
    biggest: { tradeLogId: uuid, reason: heavy(500) } },
  { name: 'removing a trade reason', send: removeReason, method: 'DELETE', limit: small, status: 200, words: 'That is too much to read at once, so nothing was removed.',
    biggest: { tradeLogId: uuid } },
  { name: 'a holding plan', send: savePlan, method: 'PUT', limit: small, status: 200, words: 'That is too much to save at once, so nothing was saved.',
    biggest: { symbol: 'LONGCODE1.AX', reason: heavy(500), level: 123456.78, levelTo: 234567.89, reviewDate: '2027-06-30', levelSetAt: '2026-12-25T00:00:00.000Z' } },
  { name: 'feedback', send: feedback, method: 'POST', limit: small, status: 200, words: 'Message too long.',
    biggest: { type: 'idea', message: heavy(4_000), email: `${'a'.repeat(190)}@lyra.test`, agreedPublic: false, from: 'box' } },
  // 401: read, then asked to sign in.
  { name: 'removing feedback', send: removeFeedback, method: 'DELETE', limit: small, status: 401, words: 'That is too much to read at once, so nothing was removed.',
    biggest: { url: 'https://github.com/owner/repo/issues/123456' } },
  // 503: read, and email is not set up in this test.
  { name: 'subscribe', send: subscribe, method: 'POST', limit: small, status: 503, words: 'That is too much to send at once, so nothing was saved.',
    biggest: { channel: 'email', email: `${'a'.repeat(200)}@lyra.test`, topics: SUBSCRIBE_TOPICS.map((topic) => topic.id), holdings: Array.from({ length: 20 }, (_, n) => `LONGCODE${n}.AX`), source: 'subscribe-page' } },
  { name: 'an opened alert', send: engaged, method: 'POST', limit: small, status: 200, words: 'That is too much to send at once, so nothing was kept.', biggest: { nid: uuid, ch: 'whatsapp' } },
  { name: 'a message to send', send: dispatch, method: 'POST', limit: DISPATCH, status: 200, words: 'That message is too long, so nothing was sent.',
    biggest: { userId: uuid, type: 'ai_briefing', title: heavy(200), body: heavy(10_000), payload: { html: heavy(10_000) } } },
];

describe.each(routes)('$name', ({ send, method, limit, status, words, biggest }) => {
  const secret = { 'x-notification-secret': SECRET };

  it('takes the biggest real request, with room to spare', async () => {
    app.service = send === dispatch ? {} : null;
    const body = JSON.stringify(biggest);
    expect(new TextEncoder().encode(body).byteLength).toBeLessThan(limit / 2);
    expect((await send(ask(method, body, secret))).status).toBe(status);
    expect(app.touched).toBeGreaterThan(0);
  });

  it('stops an oversized one part way, says so, and does nothing', async () => {
    const { state, body } = pieces(5_000);
    const response = await send(ask(method, body, secret));
    expect(response.status).toBe(413);
    expect(((await response.json()) as { error?: string }).error).toBe(words);
    expect(state.sent).toBeLessThan(limit / 1_000 + 20);
    expect(app.touched).toBe(0);
  });

  it('does not fail on a body it cannot read', async () => {
    expect((await send(ask(method, '{"a":', secret))).status).toBeLessThan(500);
  });
});

describe('dots and dashes on their own', () => {
  const notTickers = ['..', '.', '-'];

  it.each([['daily closes', closes], ['dividends and splits', actions]])('are left out of %s, and no price source is asked', async (_, send) => {
    const response = await send(ask('POST', JSON.stringify({ symbols: notTickers })));
    expect([response.status, Object.values((await response.json()) as object)]).toEqual([200, [{}]]);
    expect(app.touched).toBe(0);
  });

  it('are refused for a trade\'s prices', async () => {
    for (const symbol of notTickers) expect((await prices(ask('POST', JSON.stringify({ symbol })))).status).toBe(400);
    expect(app.touched).toBe(0);
  });

  it('are refused for an explained signal, as is a ticker over ten characters', async () => {
    const reason = async (symbol: string) => ((await (await explain(ask('POST', JSON.stringify({ symbol, ai: { mode: 'free', provider: 'openai', apiKey: '' } })))).json()) as { reason: string }).reason;
    for (const symbol of [...notTickers, 'LONGCODE.AX']) expect(await reason(symbol)).toBe('disabled');
    expect(await reason('LONGCOD.AX')).not.toBe('disabled');
  });
});

describe('what was opened or searched', () => {
  it('is still answered 200 whatever its size, and an oversized one is not kept', async () => {
    const { state, body } = pieces(5_000);
    const response = await interaction(ask('POST', body));
    expect([response.status, await response.json()]).toEqual([200, { ok: false, skipped: 'too-large' }]);
    expect(state.sent).toBeLessThan(90);
    expect(app.touched).toBe(0);
    const real = { eventType: 'filter_apply', entityType: 'theme', entityId: heavy(40), path: `/${'p'.repeat(119)}`, meta: { note: heavy(490) } };
    expect(await (await interaction(ask('POST', JSON.stringify(real)))).json()).toEqual({ ok: false, skipped: 'no-supabase' });
  });
});

describe('scheduled jobs', () => {
  it.each(['{"sweep":true}', '{"sweep":true,"retriesOnly":true}'])('the delivery sweep still runs: %s', async (body) => {
    app.service = {};
    expect(await (await dispatch(ask('POST', body, { 'x-notification-secret': SECRET }))).json()).toMatchObject({ ok: true });
  });

  // 400 means the size and the signature both passed, and only then was it found not to be a read.
  it.each([
    ['publishing an update', publish, 240_000],
    ["the circle's read", broadcast, 2_000],
  ])('%s keeps its limit in characters, in any alphabet', async (_, send, limit) => {
    const signed = (text: string) => ask('POST', text, { [SIGNATURE_HEADER]: signatureHeader(SECRET, Math.floor(Date.now() / 1000), text) });
    expect((await send(signed(heavy(limit)))).status).toBe(400);
    const over = await send(signed(heavy(limit + 1)));
    expect([over.status, await over.json()]).toEqual([413, { ok: false, reason: 'payload_too_large' }]);
    const { state, body } = pieces(5_000);
    expect((await send(ask('POST', body))).status).toBe(413);
    expect(state.sent).toBeLessThan((limit * 3) / 1_000 + 20);
  });
});

describe('messages arriving from WhatsApp', () => {
  const sign = (text: string) => ({ 'x-hub-signature-256': `sha256=${createHmac('sha256', SECRET).update(text, 'utf8').digest('hex')}` });
  const message = { from: '61400000000', id: 'made-up', timestamp: '1798156800', type: 'text', text: { body: 'help' } };
  /** One message and enough delivery notes to reach three million bytes, the most the sender allows. */
  const biggest = () => {
    const filled = (note: string) => JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '1', changes: [{ field: 'messages', value: { messages: [message], statuses: [{ note }] } }] }] });
    return filled('n'.repeat(3_000_000 - filled('').length));
  };
  beforeEach(() => vi.stubEnv('WHATSAPP_APP_SECRET', SECRET));

  it('takes the biggest one the sender allows, and answers its message once', async () => {
    const text = biggest();
    expect(text).toHaveLength(3_000_000);
    const response = await whatsapp(ask('POST', text, sign(text)));
    expect([response.status, await response.json()]).toEqual([200, { ok: true }]);
    expect(app.touched).toBe(1);
  });

  it('refuses one whose signature is for another text', async () => {
    const text = biggest();
    expect((await whatsapp(ask('POST', `${text} `, sign(text)))).status).toBe(401);
    expect(app.touched).toBe(0);
  });

  it('stops an oversized one part way, whatever its signature says', async () => {
    const { state, body } = pieces(9_000);
    const response = await whatsapp(ask('POST', body, sign('made up')));
    expect([response.status, await response.json()]).toEqual([413, { ok: false, error: 'That is too much to send at once, so nothing was read.' }]);
    expect(state.sent).toBeLessThan(4_300);
    expect(app.touched).toBe(0);
  });

  it.each([['no signature', SECRET, {}], ['no secret to check it with', '', sign('made up')]])('reads nothing when there is %s', async (_, secret, headers) => {
    vi.stubEnv('WHATSAPP_APP_SECRET', secret);
    const { state, body } = pieces(9_000);
    expect((await whatsapp(ask('POST', body, headers as Record<string, string>))).status).toBe(401);
    // A stream fills its first piece by itself, before anyone reads it.
    expect(state.sent).toBeLessThan(3);
  });
});

describe('the AI routes', () => {
  const text = (length: number, letter = 'a') => JSON.stringify(letter.repeat(length - 2));
  const guard = async (request: NextRequest) => {
    const answer = await guardAiRoute<unknown>(request);
    return answer.ok ? answer.body : [answer.response.status, await answer.response.json()];
  };
  const refused = [413, { ok: false, reason: 'payload_too_large' }];

  it('take 32,768 and refuse one more, as before', async () => {
    expect(await guard(ask('POST', text(32_768)))).toBe('a'.repeat(32_766));
    expect(await guard(ask('POST', text(32_768, '株')))).toBe(heavy(32_766));
    expect(await guard(ask('POST', text(32_769)))).toEqual(refused);
    expect(await guard(ask('POST', '{}', { 'content-length': '32769' }))).toEqual(refused);
    expect(await guard(ask('POST', '{"a":'))).toEqual([400, { ok: false, reason: 'bad_json' }]);
  });

  it('stop part way through one sent without a length', async () => {
    const { state, body } = pieces(5_000);
    expect(await guard(ask('POST', body))).toEqual(refused);
    expect(state.sent).toBeLessThan(120);
  });
});

describe('reading the exact text', () => {
  it('gives back what was sent, spaces and all, and nothing past the limit', async () => {
    const text = '{ "note" :  "株 and £" }\n';
    expect(await readTextCapped(ask('POST', text), text.length)).toBe(text);
    expect(await readTextCapped(ask('POST', text), text.length - 1)).toBeNull();
  });

  it('gives back nothing of one that broke off part way', async () => {
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++) return controller.error(new Error('the line dropped'));
        controller.enqueue(new TextEncoder().encode('{"half":'));
      },
    });
    expect(await readTextWithin(ask('POST', body), 1_000)).toBe('');
  });
});
