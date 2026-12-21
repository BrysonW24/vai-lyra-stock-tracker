/**
 * Live Wire - one rolling stream that captures every signal change plus market/policy
 * headlines, newest first. A fast "what's changing right now" surface. Composes data we
 * already have (signal changes + intelligence + calendar events); a small illustrative
 * macro/policy wire (flagged sample) renders ONLY on the demo tour - a live wire with
 * no macro newsflow is honestly empty.
 */

import type { SignalChange, SignalChangeRead } from '@/types/scanner';
import type { IntelligenceItem } from '@/lib/intelligence';
import { type CalendarEvent, eventTypeLabel } from '@/lib/calendar';
import { localDayIso } from '@/lib/local-day';

export type FeedKind = 'signal' | 'news' | 'event';
export type FeedTone = 'pos' | 'neg' | 'warn' | 'neutral';

export interface FeedItem {
  id: string;
  kind: FeedKind;
  time: string; // ISO
  ticker?: string;
  text: string;
  tone: FeedTone;
  source: string;
  sample?: boolean;
  /** The stored address of the original (article, filing, event page), when the source gave one. Never invented. */
  url?: string | null;
  /** When Lyra read it from that source (ISO), when stored. */
  readAt?: string | null;
  /** A signal row only: the engine's own change in score, and the direction it called, as recorded. */
  change?: number;
  status?: SignalChange['status'];
  read?: SignalChangeRead;
  /** The company and its group, for the line under a row: "Rocket Lab · Space launch". Set by the page. */
  who?: string;
  /** An event only: the calendar's own row, which the wire opens, and its time where one is published ("11:30am Sydney"). */
  event?: CalendarEvent;
  clock?: string | null;
}

// Illustrative macro/policy wire so the surface reads like the live BuzzFeed it will be.
// Flagged sample; replaced by live Finnhub/AI newsflow next. Kept generic on purpose -
// no fabricated specific quotes.
const SAMPLE_WIRE: FeedItem[] = [
  { id: 'w1', kind: 'news', time: '2026-06-07T13:10:00Z', text: 'White House floats tighter AI-chip export controls', tone: 'warn', source: 'Policy', sample: true },
  { id: 'w2', kind: 'news', time: '2026-06-07T11:40:00Z', ticker: 'MSFT', text: 'Microsoft lifts AI datacentre capex guidance', tone: 'pos', source: 'Wire', sample: true },
  { id: 'w3', kind: 'news', time: '2026-06-07T09:25:00Z', text: 'OpenAI ships a new flagship model tier', tone: 'pos', source: 'Wire', sample: true },
  { id: 'w4', kind: 'news', time: '2026-06-06T18:00:00Z', text: 'Anthropic expands its enterprise push with fresh funding', tone: 'pos', source: 'Wire', sample: true },
  { id: 'w5', kind: 'news', time: '2026-06-06T15:30:00Z', text: 'Fed officials signal patience on rate cuts', tone: 'neutral', source: 'Macro', sample: true },
];

function signalTone(status: SignalChange['status']): FeedTone {
  return status === 'improving' ? 'pos' : status === 'weakening' ? 'neg' : 'neutral';
}
function newsTone(sentiment: string): FeedTone {
  return sentiment === 'positive' ? 'pos' : sentiment === 'negative' ? 'neg' : 'neutral';
}

export function buildLiveWire(
  signalChanges: SignalChange[],
  intelligence: IntelligenceItem[],
  events: CalendarEvent[],
  /**
   * True when the intelligence feed is the bundled illustrative sample (no live worker
   * rows on this deployment). Flags every intelligence item `sample` so the wire never
   * shows demo headlines as real market news - the /wire half of the 2026-07-27 audit fix.
   */
  intelligenceIsSample = true,
  /**
   * True when the calendar events are the re-anchored sample seeds. Flags every event
   * item `sample` - the footer promises sample items are tagged, and calendar rows were
   * the one stream that broke that contract (2026-08-11 audit).
   */
  calendarIsSample = true,
  /** True when the signal changes come from the bundled demo dataset, not the live engine. */
  signalChangesAreSample = false,
  /**
   * True ONLY when the page itself is the demo tour. The authored macro/policy
   * SAMPLE_WIRE used to append unconditionally, so five invented June-2026 headlines
   * rendered on live and solo wires outside the demo tour (2026-08-14 audit). Sample
   * rows render only on the demo tour - a live wire with no macro newsflow is empty.
   */
  pageIsDemo = false,
  /** Today for the reader (YYYY-MM-DD): a date after it is still to come, so it belongs in the calendar. */
  todayIso = localDayIso(new Date()),
): FeedItem[] {
  const items: FeedItem[] = [];

  signalChanges.forEach((c, i) => {
    items.push({
      id: `sig-${c.symbol}-${i}`,
      kind: 'signal',
      time: c.at,
      ticker: c.symbol,
      text: `${c.label}${c.change ? ` (${c.change > 0 ? '+' : ''}${c.change})` : ''}`,
      tone: signalTone(c.status),
      source: 'Signal engine',
      sample: signalChangesAreSample || undefined,
      change: c.change,
      status: c.status,
      read: c.read,
    });
  });

  intelligence.forEach((n, i) => {
    items.push({
      id: `news-${i}`,
      kind: 'news',
      time: n.publishedAt,
      ticker: n.tickers[0],
      text: n.headline,
      tone: newsTone(n.sentiment),
      source: n.sourceName,
      sample: intelligenceIsSample,
      url: n.sourceUrl ?? null,
      readAt: n.sourceReadAt ?? null,
    });
  });

  // The wire is what has ALREADY happened, newest first - so drop UPCOMING calendar
  // events (those belong in the Calendar, not the "what just changed" stream). Today
  // is the reader's own, from the REQUEST clock: deriving it from item timestamps let stale
  // (or sample) timestamps define "now", hiding genuinely past calendar events as "future"
  // and leaving the Events filter permanently empty (2026-08-14 audit). A day's grace past
  // it put tomorrow's reports above everything that had happened (walk, 20 Dec).

  if (pageIsDemo) items.push(...SAMPLE_WIRE);
  events.forEach((e, i) => {
    if (e.date > todayIso) return;
    items.push({
      id: `evt-${e.id ?? i}`,
      kind: 'event',
      time: `${e.date}T00:00:00Z`,
      ticker: e.ticker ?? undefined,
      text: e.title,
      tone: e.importance === 'high' ? 'warn' : 'neutral',
      source: e.source?.name ?? eventTypeLabel(e.type),
      sample: calendarIsSample,
      url: e.source?.url ?? null,
      readAt: e.source?.readAt ?? null,
      event: e,
    });
  });

  return items.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
}
