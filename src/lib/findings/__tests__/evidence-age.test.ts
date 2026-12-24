/** Every finding's evidence said "fresh", however old, until 25 Dec 2026. It is worked out from the evidence's own time. */
import { describe, expect, it } from 'vitest';
import { findingFromEvent, findingsFromEvents, type NotificationEventRow } from '../from-events';

const NOW = new Date('2026-12-24T12:00:00Z');
const row = (created_at: string | null, over: Partial<NotificationEventRow> = {}): NotificationEventRow => ({
  id: 'evt-1', type: 'signal_alert', title: 'EXA setup firming', body: 'Volume confirming.', symbol: 'EXA', created_at, ...over,
});
const freshness = (created_at: string | null) => findingFromEvent(row(created_at), NOW).evidence[0]!.freshness;

describe('how old a finding’s evidence is', () => {
  it('goes by the evidence’s own time', () => {
    expect(freshness('2026-12-24T09:00:00Z')).toBe('fresh');
    expect(freshness('2026-12-23T12:00:00Z')).toBe('fresh');
    expect(freshness('2026-12-23T11:59:00Z')).toBe('recent');
    expect(freshness('2026-12-17T12:00:00Z')).toBe('recent');
    expect(freshness('2026-12-17T11:59:00Z')).toBe('stale');
    expect(freshness('2026-07-20T09:00:00Z')).toBe('stale');
  });

  it('says the date is not known with no time, one that is not a time, or one still to come', () => {
    expect(freshness(null)).toBe('date not known');
    expect(freshness('soon')).toBe('date not known');
    expect(freshness('2026-12-25T12:00:00Z')).toBe('date not known');
  });

  it('keeps a finding with no time in the list, with no day made up for it', () => {
    const [finding] = findingsFromEvents([row(null)], [], NOW);
    expect(finding!.createdAt).toBe('');
    expect(finding!.evidence[0]!.eventDate).toBe('');
    expect(finding!.timeline).toEqual([]);
  });

  it('never calls a finding with no time the earlier of two', () => {
    const [undated, dated] = findingsFromEvents([row(null), row('2026-12-24T09:00:00Z', { id: 'evt-2' })], [], NOW);
    expect(undated!.replacedOn).toBeUndefined();
    expect(dated!.replacedOn).toBeUndefined();
  });
});
