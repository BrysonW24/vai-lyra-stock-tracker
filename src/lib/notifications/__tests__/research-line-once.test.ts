import { describe, expect, it } from 'vitest';
import { buildSlackTextForEvent } from '../slack-templates';
import { buildTelegramTextForEvent } from '../telegram-templates';
import { RESEARCH_SUFFIX, renderNotificationPushBody, renderNotificationText, withoutResearchLine } from '../templates';
import type { NotificationEvent } from '../types';

// The daily digest's body closes with the research line, and every channel adds its own at the foot:
// the reader saw it twice (found 18 Dec). Each channel now says it once, at the end.
const digest = (over: Partial<NotificationEvent> = {}): NotificationEvent => ({
  id: 'evt-digest',
  type: 'daily_digest',
  userId: 'u1',
  triggerReason: 'Scheduled daily digest for Thursday 17 December',
  title: '1 strong setup and 2 to watch today',
  body: [
    'Scanner today: 40 symbols scored, 1 strong setup, 2 watchlist setups, 1 alert sent.',
    'Top setups: NWCH 78/100 (+6), HBGR 64/100, KSTL 61/100.',
    RESEARCH_SUFFIX,
  ].join('\n'),
  evidenceRefs: [],
  url: 'https://example.com/radar',
  relevanceScore: 100,
  dedupeKey: 'daily_digest:u1:2026-12-17',
  idempotencyKey: 'idem-digest',
  createdAt: '2026-12-17T09:00:00.000Z',
  ...over,
});

const times = (text: string) => text.split(RESEARCH_SUFFIX).length - 1;

describe('the research line appears once', () => {
  const renderers: Array<[string, (event: NotificationEvent) => string]> = [
    ['Telegram', (event) => buildTelegramTextForEvent(event)],
    ['Slack', (event) => buildSlackTextForEvent(event)],
    ['push', renderNotificationPushBody],
    ['plain text', renderNotificationText],
  ];

  it.each(renderers)('%s: a digest whose body already ends with it says it once, at the foot', (_name, render) => {
    const text = render(digest());
    expect(times(text)).toBe(1);
    // The last line is the research line (Telegram wraps it in italics, Slack in underscores).
    expect(text.trim().split('\n').at(-1)).toMatch(/^(<i>|_)?Research, not advice\.(<\/i>|_)?$/);
    // The data lines are all still there.
    expect(text).toContain('Top setups: NWCH 78/100 (+6), HBGR 64/100, KSTL 61/100.');
  });

  it.each(renderers)('%s: a body without it still gets it once', (_name, render) => {
    const text = render(digest({ body: 'Scanner today: 40 symbols scored, 0 strong setups, 0 watchlist setups, 0 alerts sent.' }));
    expect(times(text)).toBe(1);
  });
});

// The 5-day follow-up said it twice as well: its body ended the figures line with the research words.
// The worker now closes the body with the research line on a line of its own (build_followup_body),
// so each renderer drops it whole and adds its own once.
const followup = (body: string): NotificationEvent => ({
  ...digest(),
  id: 'evt-followup',
  type: 'signal_followup',
  title: 'NWCH follow-up: +7.0% in 5 days',
  triggerReason: '5-day horizon resolved for the strong_setup signal from 2026-12-10T14:00:00+00:00',
  relatedEntityType: 'symbol',
  relatedEntityId: 'NWCH',
  dedupeKey: 'signal_followup:NWCH:2026-12-10T14:00:00+00:00',
  body,
});
const figures =
  'NWCH strong setup from 2026-12-10 (score 82): +7.0% after 5 trading days (1d +1.2%, max upside +9.1%, max drawdown -2.4%).'
  + ' 26 of 41 similar setups (63%) rose more than 0.3% in 5 trading days. The middle one moved +3.2%.'
  + ' The Strong list is a reading list, not yet shown to beat the average scanned stock.';

describe('the 5-day follow-up says the research line once', () => {
  const renderers: Array<[string, (event: NotificationEvent) => string]> = [
    ['Telegram', (event) => buildTelegramTextForEvent(event)],
    ['Slack', (event) => buildSlackTextForEvent(event)],
    ['push', renderNotificationPushBody],
    ['plain text', renderNotificationText],
  ];

  it.each(renderers)('%s: once, at the foot, with every figure kept', (_name, render) => {
    const text = render(followup(`${figures}\n${RESEARCH_SUFFIX}`));
    expect(times(text)).toBe(1);
    expect(text.trim().split('\n').at(-1)).toMatch(/^(<i>|_)?Research, not advice\.(<\/i>|_)?$/);
    expect(text).toContain('+7.0% after 5 trading days');
    expect(text).toContain('26 of 41 similar setups (63%) rose more than 0.3% in 5 trading days. The middle one moved +3.2%.');
  });
});

describe('withoutResearchLine', () => {
  it('removes only a closing line that is the research line alone', () => {
    expect(withoutResearchLine(`One.\nTwo.\n${RESEARCH_SUFFIX}\n`)).toBe('One.\nTwo.');
    expect(withoutResearchLine(`One.\n${RESEARCH_SUFFIX}\n${RESEARCH_SUFFIX}`)).toBe('One.');
  });

  it('keeps a line that carries other words with it, and a line in the middle', () => {
    expect(withoutResearchLine(`One.\nReply STOP to unsubscribe · ${RESEARCH_SUFFIX}`)).toBe(`One.\nReply STOP to unsubscribe · ${RESEARCH_SUFFIX}`);
    expect(withoutResearchLine(`${RESEARCH_SUFFIX}\nTwo.`)).toBe(`${RESEARCH_SUFFIX}\nTwo.`);
  });
});
