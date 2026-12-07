import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendWhatsAppMessage } from '../whatsapp';
import { buildSummaryReadyTemplate, WHATSAPP_TEMPLATE_BODIES } from '../whatsapp-templates';

const TO = '+61400000000'; // not a real number
const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  for (const name of ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_APP_SECRET', 'WHATSAPP_API_VERSION']) vi.stubEnv(name, '');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

function configure() {
  vi.stubEnv('WHATSAPP_ACCESS_TOKEN', 'test-token');
  vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', '123');
  vi.stubEnv('WHATSAPP_APP_SECRET', 'test-secret');
}

const message = buildSummaryReadyTemplate({ summaryName: 'daily digest', dateLabel: '2026-12-07', url: 'https://lyra.example/updates' });

describe('the WhatsApp sender', () => {
  it('sends nothing without an account', async () => {
    expect((await sendWhatsAppMessage(TO, message, 'k1')).status).toBe('demo_logged');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts a template with the proof of the app secret', async () => {
    configure();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] })));
    expect(await sendWhatsAppMessage(TO, message, 'k2')).toMatchObject({ status: 'sent', providerMessageId: 'wamid.1' });
    const [url, init] = fetchMock.mock.calls[0];
    const proof = createHmac('sha256', 'test-secret').update('test-token').digest('hex');
    expect(url).toBe(`https://graph.facebook.com/v27.0/123/messages?appsecret_proof=${proof}`);
    expect(JSON.parse(init.body)).toMatchObject({ to: TO, type: 'template', template: { name: 'lyra_summary_ready', language: { code: 'en' } } });
  });

  it('reports a refusal or a broken connection without throwing or repeating a secret', async () => {
    configure();
    fetchMock.mockResolvedValueOnce(new Response('bad token test-token', { status: 401 })).mockRejectedValueOnce(new Error('test-secret leaked'));
    for (const key of ['k3', 'k4']) {
      const result = await sendWhatsAppMessage(TO, message, key);
      expect(result.status).toBe('failed');
      expect(result.errorMessage).not.toMatch(/test-token|test-secret/);
    }
  });
});

describe('the template bodies as they would be submitted', () => {
  it.each(Object.entries(WHATSAPP_TEMPLATE_BODIES))('%s fits the published limits and starts and ends with words', (name, body) => {
    expect(name).toMatch(/^[a-z0-9_]+$/);
    expect(body.length).toBeLessThanOrEqual(1024);
    expect(body).not.toContain('\n');
    expect(body).not.toMatch(/^\{\{|\}\}\s*$/);
    const slots = [...new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map((match) => Number(match[1])))].sort((a, b) => a - b);
    expect(slots).toEqual(slots.map((_, index) => index + 1));
    // The approval notice names the paper order it is asking about; every other body reports only.
    if (name !== 'lyra_order_approval_required') {
      expect(body).toMatch(/Research, not advice\.$/);
      expect(body).not.toMatch(/\b(buy|sell|trim|should|consider|recommend)\b/i);
    }
  });
});
