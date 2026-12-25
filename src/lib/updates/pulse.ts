/**
 * The first words of Updates (updates-one-read-b-v3.html): the pulse of the session, and the one thing
 * that could go wrong beside the one setup worth a look. Both are written by code from figures already
 * read: the pulse from the session's stored figures (session-view.ts, the same ones the bars and counts
 * are drawn from), the risk from the name's own daily closes. No model writes either, and neither says
 * what to do.
 */
import type { DatedClose } from '@/lib/live-signals';
import { dayLabel } from '@/lib/local-day';
import { moveSide } from '@/lib/updates/flat-band';
import type { SessionView } from '@/lib/updates/session-view';

/** The short group names of the phone design. Every other group keeps its full name. */
const SHORT_GROUP: Record<string, string> = { Semiconductors: 'Chips', 'Cloud and data': 'Cloud' };
export const shortGroup = (name: string): string => SHORT_GROUP[name] ?? name;

/**
 * One sentence a line: which way most names went, then the group that led that way. A group is named
 * only when its own average went that way too, by the same flat band the up and down counts use, so a
 * group whose bar reads 0.0% never "led". With as many up as down no group is said to lead.
 */
export function pulseLines(view: Pick<SessionView, 'up' | 'down' | 'flat' | 'groups'>): string[] {
  if (view.up + view.down + view.flat === 0) return [];
  if (view.up === view.down) return ['As many rose as fell.'];
  const rose = view.up > view.down;
  const lead = rose ? view.groups[0] : view.groups[view.groups.length - 1];
  const led = lead && moveSide(lead.mean) === (rose ? 'up' : 'down') ? [`${shortGroup(lead.name)} led ${rose ? 'higher' : 'lower'}.`] : [];
  return [rose ? 'More rose than fell.' : 'More fell than rose.', ...led];
}

export interface SetupRisk {
  fact: string;
  /** Where the fact is from, or what it does not mean. */
  from: string;
}

const DAY_MS = 86_400_000;

/**
 * One fact about a name that has just bounced, from the closes behind its small line. A name already
 * up over those days says by how much; otherwise its largest fall in them, whatever its size. No cutoff
 * of Lyra's own decides which names get a line. Closes that could not be read say so, which is not
 * the same as nothing being wrong.
 */
export function setupRisk(closes: readonly DatedClose[] | null | undefined): SetupRisk {
  const points = (closes ?? []).flatMap(({ day, close }) => (typeof close === 'number' && Number.isFinite(close) && close > 0 ? [{ day, close }] : []));
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last || points.length < 2) {
    return { fact: 'Lyra could not check what could go wrong', from: 'Its past prices could not be read just now' };
  }
  const days = Math.max(1, Math.round((Date.parse(`${last.day}T12:00:00Z`) - Date.parse(`${first.day}T12:00:00Z`)) / DAY_MS));
  const from = `Daily closes, ${dayLabel(first.day)} to ${dayLabel(last.day)}`;
  const up = Math.round((last.close / first.close - 1) * 100);
  if (up > 0) return { fact: `Already up ${up}% in ${days} days`, from };
  let top = first;
  let worst: { pct: number; top: typeof first; bottom: typeof first } | null = null;
  for (const point of points) {
    if (point.close > top.close) top = point;
    const pct = ((top.close - point.close) / top.close) * 100;
    if (pct > (worst?.pct ?? 0)) worst = { pct, top, bottom: point };
  }
  const fell = worst ? Math.round(worst.pct) : 0;
  if (!worst || fell === 0) return { fact: `No fall in its last ${days} days of closes`, from };
  return { fact: `Fell ${fell}% between ${dayLabel(worst.top.day)} and ${dayLabel(worst.bottom.day)}`, from };
}
