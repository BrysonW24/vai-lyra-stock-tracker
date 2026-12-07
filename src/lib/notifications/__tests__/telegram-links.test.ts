import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildTelegramTextForEvent } from '../telegram-templates';
import type { NotificationEvent } from '../types';

const event = (url: string): NotificationEvent => ({
  id: 'e1',
  type: 'signal_alert',
  severity: 'medium',
  userId: 'u1',
  triggerReason: 'Reason',
  title: 'NVDA setup',
  body: 'Body',
  evidenceRefs: [],
  url,
  relevanceScore: 70,
  dedupeKey: 'd1',
  idempotencyKey: 'i1',
  createdAt: '2026-12-07T00:00:00.000Z',
});

describe('the Open in Lyra link on a Telegram alert', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('turns the path dispatch builds into a full address, keeping its query', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://lyra.example/');
    expect(buildTelegramTextForEvent(event('/tickers/NVDA?nid=e1&ch=telegram'))).toContain(
      '<a href="https://lyra.example/tickers/NVDA?nid=e1&amp;ch=telegram">Open in Lyra</a>',
    );
  });

  it('falls back to the worker base, and shows no link when neither is set', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
    vi.stubEnv('APP_BASE_URL', 'https://base.example');
    expect(buildTelegramTextForEvent(event('/portfolio'))).toContain('href="https://base.example/portfolio"');
    vi.stubEnv('APP_BASE_URL', '');
    expect(buildTelegramTextForEvent(event('/portfolio'))).not.toContain('Open in Lyra');
  });

  it('never lets a path leave the app', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://lyra.example');
    for (const url of ['//evil.example/x', '/\\evil.example/x', 'javascript:alert(1)', 'tickers/NVDA']) {
      expect(buildTelegramTextForEvent(event(url))).not.toContain('Open in Lyra');
    }
  });
});
