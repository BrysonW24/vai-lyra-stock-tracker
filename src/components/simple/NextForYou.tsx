'use client';

import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { ListChecks } from 'lucide-react';
import { Notice } from '@/components/ScreenKit';
import { NextStepRow } from '@/components/ScreenKitCards';
import { LimitNotChecked, PastYourLimit } from '@/components/simple/PastYourLimit';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { handOver } from '@/lib/hand-over';
import { DEFAULT_DAY_ZONE } from '@/lib/local-day';
import { bringBack, keepPutAway, putAwayBy, putAwayForGood, putAwayNow } from '@/lib/next-away';
import { nextRows, pastLimit, type NextInput, type NextRow } from '@/lib/next-rows';
import { oneNameLimit } from '@/lib/size-limit';
import { clockIn } from '@/lib/timezone';

/**
 * What Home already says in a place of its own: the setup row under Your book, the Telegram card, the account line,
 * and Your book for a holding with no price or an unclear share count. Said here as well, it would be on the page twice.
 */
export const SAID_ON_HOME: ReadonlySet<string> = new Set(['no-account', 'device-only', 'setup', 'telegram', 'nothing-held', 'nothing-watched', 'split', 'no-price']);

const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** The line under the title: what these rows are about. */
function aboutWords(place: NextInput['place'], rows: NextRow[], holds: boolean): string | undefined {
  if (rows.length === 0) return undefined;
  if (place === 'sample') return 'To make this yours';
  if (rows.every((row) => row.kind === 'setup')) return 'To finish setting up';
  // A pretend trade can be the only thing kept, with nothing held.
  return holds || rows.some((row) => row.key.startsWith('test:')) ? 'Facts Lyra holds about you today' : 'From the names you watch';
}

/**
 * "Next for you" on Home (ask-next-steps-v3.html): at most three facts Lyra holds about this reader, each with one
 * thing to open and "Not now". The rules are in lib/next-rows.ts. It says a fact and a place, and never what to do
 * with a holding. All is quiet only when everything was read and there is nothing; what was not read is named.
 *
 * Above it, "Past your limit" when a holding is past the limit this reader set. It is drawn from here so that every Home
 * (an account, Solo, a visitor's own names) has it from the same facts and the same "Not now".
 */
export function NextForYou({ reader, away, nowIso, reading = false, saidElsewhere = SAID_ON_HOME, ...given }: Omit<NextInput, 'now' | 'putAway' | 'saidElsewhere'> & {
  /** Whose "Not now" these are (lib/next-reader.ts), and the ones this browser already has. */
  reader: string;
  away: string[];
  /** The server's clock, so the first paint and the browser agree on "today". */
  nowIso: string;
  /** What this device keeps has not been read yet: nothing is said about it. */
  reading?: boolean;
  saidElsewhere?: ReadonlySet<string>;
}) {
  const [marks, setMarks] = useState(away);
  const [removed, setRemoved] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  const now = useMemo(() => new Date(nowIso), [nowIso]);

  useEffect(keepPutAway, []);
  // The row that held the focus is gone, so it goes to the card: the next Tab is the first row that is left.
  useEffect(() => {
    if (removed > 0) card.current?.focus();
  }, [removed]);

  const draw = (sub: string | undefined, children: ReactNode) => (
    <div ref={card} tabIndex={-1} data-next-for-you className="focus:outline-none">
      <SimpleSection title="Next for you" icon={ListChecks} sub={sub} rows>{children}</SimpleSection>
    </div>
  );
  if (reading) return null;

  const putAway = putAwayBy(reader, marks);
  const input: NextInput = { ...given, now, putAway, saidElsewhere };
  const past = pastLimit(input);
  // Only a reader with a limit of their own had something to check.
  const unchecked = Boolean(given.unavailable) && given.place !== 'sample' && !given.limitsUnread && oneNameLimit(given.maxPositionPct).own;
  const next = nextRows(input);
  const { rows } = next;
  const notNow = (row: NextRow) => {
    setMarks(putAwayNow(reader, ...(row.covers ?? [row.key])));
    setRemoved((count) => count + 1);
  };

  // A link that opens on a name passes the name on, never in its address: components/HandsOver, for a kit row that is a list item.
  const pass = (event: MouseEvent<HTMLUListElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !(event.target as Element).closest('a')) return;
    const to = rows[[...event.currentTarget.children].findIndex((row) => row.contains(event.target as Node))]?.action.handsOver;
    if (to) handOver(to.to, to.symbol);
  };

  const notes = given.place === 'sample' || given.unavailable ? [] : [
    next.more > 0 ? `${next.more} more after ${rows.length === 1 ? 'this' : 'these'}.` : null,
    rows.length === 0 && next.putAway > 0 ? `${next.putAway} ${next.putAway === 1 ? 'row' : 'rows'} put away on this device.` : null,
    next.leftOut ? `${next.leftOut}.` : null,
    next.unread.length > 0 ? `Lyra could not read ${listed(next.unread)} just now.` : null,
  ].filter((note): note is string => note !== null);

  // Lyra's own trouble is said, and the rows that do not need the holdings are still drawn under it.
  // Where the limit card says the holdings were not read, it is not said twice.
  const trouble = given.unavailable && !unchecked ? <Notice kind="trouble" headline="Your book did not load." lines={['Nothing is said about it until it does.']} /> : null;
  const silent = rows.length === 0 && notes.length === 0 && !trouble && !next.quiet;
  if (silent && past.length === 0 && !unchecked) return null;

  const nextCard = silent ? null : draw(
    aboutWords(given.place, rows, given.holdings.length > 0),
    <>
      {trouble}
      {rows.length > 0 ? (
        <ul onClickCapture={pass}>
          {rows.map((row) => (
            <NextStepRow
              key={row.key}
              kind={row.kind}
              fact={row.text}
              second={row.detail}
              action={{ label: row.action.label, href: row.action.href, prefetch: false }}
              onNotNow={() => notNow(row)}
            />
          ))}
        </ul>
      ) : null}
      {next.quiet ? (
        <div className="py-1.5">
          <p className="text-body font-semibold text-ink">Nothing needs you today</p>
          <p className="mt-[2px] text-small text-ink-3">{`Lyra checked ${listed(next.checked)} at ${clockIn(now, DEFAULT_DAY_ZONE)}.`}</p>
        </div>
      ) : null}
      {notes.map((note) => <p key={note} className="py-1.5 text-xs text-ink-3">{note}</p>)}
    </>,
  );

  return (
    <div className="grid grid-cols-1 gap-[12px]">
      {unchecked ? <LimitNotChecked /> : (
        <PastYourLimit
          flags={past}
          away={putAway}
          place={given.place}
          mode={given.mode}
          onNotNow={(keys) => setMarks(putAwayNow(reader, ...keys))}
          onStop={(key) => setMarks(putAwayForGood(reader, key))}
          onShow={(keys) => setMarks(bringBack(reader, ...keys))}
        />
      )}
      {nextCard}
    </div>
  );
}
