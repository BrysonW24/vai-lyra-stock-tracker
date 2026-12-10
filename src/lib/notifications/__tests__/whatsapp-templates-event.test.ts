import { describe, expect, it } from 'vitest';
import { buildWhatsAppMessageForEvent } from '../whatsapp-templates';
import type { NotificationEvent } from '../types';

function baseEvent(overrides: Partial<NotificationEvent>): NotificationEvent {
  return {
    id: 'evt-1',
    type: 'signal_alert',
    severity: 'high',
    userId: 'user-1',
    triggerReason: 'RSI reset in the 35-50 band with improving MACD',
    title: 'NVDA early turn',
    body: 'NVDA score 82, near 60-period low.',
    evidenceRefs: [],
    relatedEntityType: 'symbol',
    relatedEntityId: 'NVDA',
    url: '/tickers/NVDA',
    relevanceScore: 82,
    dedupeKey: 'signal_alert:NVDA:2026-06-18',
    idempotencyKey: 'evt-1:event',
    createdAt: '2026-06-18T01:00:00.000Z',
    ...overrides,
  };
}

describe('buildWhatsAppMessageForEvent', () => {
  it('maps a signal_alert event onto the approved signal template using real fields', () => {
    const message = buildWhatsAppMessageForEvent(baseEvent({}));
    expect(message.kind).toBe('template');
    if (message.kind !== 'template') return;
    expect(message.name).toBe('lyra_signal_alert');
    const params = message.components[0].parameters.map((p) => p.text);
    // symbol, score, delta, action state, trigger reason, evidence url
    expect(params[0]).toBe('NVDA');
    expect(params[1]).toBe('82');
    expect(params[5]).toBe('/tickers/NVDA');
    expect(message.previewText).toContain('NVDA');
  });

  it('maps a portfolio_risk event onto the approved portfolio-risk template', () => {
    const message = buildWhatsAppMessageForEvent(
      baseEvent({ type: 'portfolio_risk', relatedEntityId: 'TSLA', severity: 'critical' }),
    );
    expect(message.kind).toBe('template');
    if (message.kind !== 'template') return;
    expect(message.name).toBe('lyra_portfolio_risk');
    expect(message.components[0].parameters[0].text).toBe('TSLA');
  });

  it('says a scheduled summary is ready and links to it, claiming nothing about its contents', () => {
    const message = buildWhatsAppMessageForEvent(baseEvent({ type: 'weekly_report', url: 'https://lyra.example/updates' }));
    expect(message.kind === 'template' && message.name).toBe('lyra_summary_ready');
    if (message.kind !== 'template') return;
    expect(message.previewText).toContain('your weekly report for 2026-06-18 is ready');
    expect(message.previewText).not.toMatch(/movers|triggers/i);
  });

  it('sends a price move or crossed level as the engine sentence, never as a signal score', () => {
    const body = 'NVDA closed above your level of $120.00.';
    const message = buildWhatsAppMessageForEvent(baseEvent({ type: 'watchlist_price_move', body, relevanceScore: 100 }));
    expect(message.kind === 'template' && message.name).toBe('lyra_price_note');
    if (message.kind !== 'template') return;
    expect(message.previewText).toContain(body);
    expect(message.previewText).not.toMatch(/score|last scan/i);
  });

  it('falls back to freeform text for order-approval events (no fabricated order numbers)', () => {
    const message = buildWhatsAppMessageForEvent(
      baseEvent({ type: 'order_approval_required', title: 'Approval required', body: 'Approve or reject.' }),
    );
    expect(message.kind).toBe('text');
    if (message.kind !== 'text') return;
    expect(message.body).toContain('Approval required');
  });

  it("dates a summary on the reader's own calendar, not UTC (row 529)", () => {
    // 23:30 UTC on 10 Dec is 10:30 on 11 Dec in Sydney.
    const event = baseEvent({ type: 'daily_digest', createdAt: '2026-12-10T23:30:00.000Z' });
    const dated = (message: ReturnType<typeof buildWhatsAppMessageForEvent>) => JSON.stringify(message);
    expect(dated(buildWhatsAppMessageForEvent(event, 'Australia/Sydney'))).toContain('2026-12-11');
    expect(dated(buildWhatsAppMessageForEvent(event, 'UTC'))).toContain('2026-12-10');
    expect(dated(buildWhatsAppMessageForEvent(event))).toContain('2026-12-11');
  });

  it('never throws and degrades to text on an unparseable timestamp', () => {
    const message = buildWhatsAppMessageForEvent(baseEvent({ type: 'daily_digest', createdAt: 'not-a-date' }));
    // Digest mapping must still produce a valid template via the today fallback date.
    expect(message.kind).toBe('template');
  });

  it('renders periodic reviews as honest text carrying the FULL measured body - never the signal template', () => {
    // These used to fall through to the signal template: "Lyra signal: PORTFOLIO score 100
    // (+0 vs last scan)" - a review mislabeled as a signal with a fabricated-looking delta and
    // the entire measured body (return %, movers, benchmark) silently dropped.
    const reviewBody = 'July return +2.4% vs S&P 500 +1.1%. Best: NVDA +9.2%. Toughest: TSLA -4.0%.';
    for (const type of ['monthly_review', 'quarterly_review', 'yearly_review'] as const) {
      const message = buildWhatsAppMessageForEvent(
        baseEvent({ type, title: 'Monthly review', body: reviewBody, triggerReason: 'Scheduled July 2026 review' }),
      );
      expect(message.kind).toBe('text');
      if (message.kind !== 'text') continue;
      expect(message.body).toContain(reviewBody); // the measured content survives
      expect(message.body).not.toContain('vs last scan'); // and it is not dressed as a signal
    }
  });

  it('renders macro events and CGT notices as text with their bodies intact (same body-dropping class)', () => {
    for (const type of ['macro_event', 'cgt_anniversary'] as const) {
      const body = 'RBA held the cash rate at 3.85%. Statement tone: neutral.';
      const message = buildWhatsAppMessageForEvent(baseEvent({ type, title: 'RBA decision', body }));
      expect(message.kind).toBe('text');
      if (message.kind !== 'text') continue;
      expect(message.body).toContain(body);
    }
  });
});
