import { describe, expect, it } from 'vitest';
import { STRONG_LIST_UNTESTED } from '@/lib/score-words';
import { buildSlackTextForEvent } from '../slack-templates';
import { buildTelegramTextForEvent } from '../telegram-templates';
import { MAX_MESSAGE_LENGTH, RESEARCH_SUFFIX, renderNotificationPushBody, renderNotificationText } from '../templates';
import type { NotificationEvent } from '../types';

const LINE = 'A reading list: not yet shown to beat the average stock.';
const alert = (over: Partial<NotificationEvent> = {}): NotificationEvent => ({
  id: 'e1',
  type: 'signal_alert',
  userId: 'u1',
  title: 'NWCH strong setup',
  body: 'Score 78/100 (+6), RSI 42',
  triggerReason: 'New strong setup.',
  evidenceRefs: [],
  relatedEntityType: 'symbol',
  relatedEntityId: 'NWCH',
  relevanceScore: 78,
  dedupeKey: 'signal_alert:NWCH:score_jump:2026-12-17',
  idempotencyKey: 'i1',
  createdAt: '2026-12-17T09:00:00.000Z',
  ...over,
});
const digest = (body: string, title = 'Today') =>
  alert({ type: 'daily_digest', title, body, triggerReason: 'Scheduled daily digest', relatedEntityType: undefined, relatedEntityId: undefined, dedupeKey: 'daily_digest:u1:2026-12-17' });
const times = (text: string) => text.split(LINE).length - 1;

const RENDERERS: Array<[string, (event: NotificationEvent) => string]> = [
  ['Telegram', (event) => buildTelegramTextForEvent(event)],
  ['Slack', (event) => buildSlackTextForEvent(event)],
  ['push', renderNotificationPushBody],
  ['plain text', renderNotificationText],
];

describe.each(RENDERERS)('%s says what a score is worth', (_name, render) => {
  it('once, in an alert, with its figures kept', () => {
    expect(STRONG_LIST_UNTESTED).toBe(LINE);
    const text = render(alert());
    expect(times(text)).toBe(1);
    expect(text).toContain('Score 78/100 (+6), RSI 42');
  });

  it('once, where the body already carries it on a line or in a sentence', () => {
    for (const body of [`Top setups: NWCH 78/100.\n${LINE}\n${RESEARCH_SUFFIX}`, `NWCH strong setup (score 82): +7.0%. ${LINE}\n${RESEARCH_SUFFIX}`]) {
      const text = render(digest(body));
      expect(times(text)).toBe(1);
      expect(text.split(RESEARCH_SUFFIX)).toHaveLength(2);
    }
  });

  it('still, where a long digest is cut to fit', () => {
    expect(times(render(digest(`Top setups: NWCH 78/100, ${'HBGR 64/100, '.repeat(600)}\n${LINE}\n${RESEARCH_SUFFIX}`)))).toBe(1);
  });

  it('never, where no score or strong setup is given, or the figure is not the scan’s', () => {
    expect(times(render(digest('40 symbols scored, 0 strong setups, 0 alerts sent.')))).toBe(0);
    expect(times(render(alert({ type: 'paper_fill', title: 'Practice order filled', body: 'NWCH, score 78', triggerReason: 'Filled', dedupeKey: 'paper_fill:x' })))).toBe(0);
  });
});

describe('the short channels', () => {
  it('stay inside their limit with every fixed line at its longest', () => {
    const long = alert({ title: 't'.repeat(300), body: 'b'.repeat(900), triggerReason: 'r'.repeat(400) });
    for (const text of [renderNotificationText(long), renderNotificationPushBody(long)]) {
      expect(text.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
      expect(times(text)).toBe(1);
      expect(text.endsWith(RESEARCH_SUFFIX)).toBe(true);
    }
  });
});
