import type { ReactNode } from 'react';
import { AiGeneratedLabel } from '@/components/AiGeneratedLabel';
import { LocalTime } from '@/components/LocalTime';
import { Notice, TextAction } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { SessionRows } from '@/components/updates/SessionRows';
import { UpdateRow } from '@/components/updates/UpdateRow';
import { dayLabel, localDayIso } from '@/lib/local-day';
import { closeOn, isTradingDay, shiftDay, US_MARKET_CALENDAR_END } from '@/lib/market-story/load';
import { PILOT_OPENING } from '@/lib/pilot';
import { splitSentences } from '@/lib/sentences';
import type { SessionView } from '@/lib/updates/session-view';
import type { PublishedRead } from '@/lib/updates/store';
import { paragraphs, SOLO_STALE_READ_NOTE, STALE_READ_NOTE, writerLabel } from '@/lib/updates/view';
import { panelClass } from '@/lib/ui';

/** The same New York holiday and half-day calendar as Market Story. */
export function sessionDay(now: Date) {
  const today = localDayIso(now, 'America/New_York');
  const closed = !isTradingDay(today);
  let last = !closed && now >= closeOn(today) ? today : shiftDay(today, -1);
  while (!isTradingDay(last)) last = shiftDay(last, -1);
  let next = shiftDay(today, 1);
  while (!isTradingDay(next)) next = shiftDay(next, 1);
  return { today, last, closed, next: next >= '2026-01-01' && next <= US_MARKET_CALENDAR_END ? next : null };
}

function ReadRow({ read, closed }: { read: PublishedRead; closed: boolean }) {
  const parts = paragraphs(read.prose);
  const sentences = parts.flatMap(splitSentences);
  if (!sentences.length) return null;
  const preview = sentences.slice(0, 2).join(' ');
  return (
    <UpdateRow
      name="Lyra's read"
      second={closed ? sentences[0] : undefined}
      preview={closed ? undefined : <p className="text-pretty leading-[1.4]">{preview}</p>}
    >
      <div className="space-y-3">
        <AiGeneratedLabel size={12} />
        {/* One sentence a line, as revision 3 opens it. Which model wrote it sits behind How it works in the source line. */}
        <p className="text-sub leading-relaxed text-ink">
          {sentences.map((sentence, index) => (
            <span key={index} className="block text-pretty">{sentence}</span>
          ))}
        </p>
      </div>
      <TextAction label="How it works" href="/account/how-it-works" />
    </UpdateRow>
  );
}

interface MarketReadProps {
  read: PublishedRead | null | undefined;
  available: boolean;
  /** The published read could not be loaded: `read` is then the last good one, or null when none is kept. */
  failed?: { lastGoodAt: string | null; /** `read` is the database's copy of the last published read. */ saved?: true };
  solo?: boolean;
  view?: SessionView | null;
  computedAt?: string;
  now?: Date;
  children?: ReactNode;
  coverage?: ReactNode;
  afterRows?: ReactNode;
}

/** Only draw the interactive figures from a matching session. Otherwise keep the original published blocks. */
export function MarketReadView({ read, available, failed, solo, view, computedAt, now = new Date(), children, coverage, afterRows }: MarketReadProps) {
  const { today, last, next, closed } = sessionDay(now);
  const stale = read && read.session < last;
  const unavailable = solo
    ? ['Market read: data unavailable.', 'The prices for the last session could not be read.']
    : failed
      ? ['The last published read could not be loaded.']
      : available
        ? ['No read has been published yet.', 'One appears after the US close once it has been checked.']
        : ['Updates are not switched on here.'];
  const lastGood = failed?.lastGoodAt ? <>Last good read <LocalTime iso={failed.lastGoodAt} /></> : null;
  const weekday = read && new Date(`${read.session}T12:00:00Z`).toLocaleDateString('en-AU', { weekday: 'long', timeZone: 'UTC' });
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-[12px]">
      <PageHeader title="Updates" sub={read ? (closed && !stale ? dayLabel(today) : `US session · ${dayLabel(read.session)}`) : undefined} />
      {read === undefined ? (
        <Notice headline="Working out the last session from public prices…" />
      ) : !read ? (
        <Notice kind="trouble" headline="Today's read is unavailable right now." lines={unavailable} />
      ) : failed?.saved ? (
        // The store did not answer and this server had loaded no read: the database's copy, said plainly.
        <Notice kind="trouble" headline="Lyra could not check for a newer read." lines={[`This is the last saved read, from ${dayLabel(read.session)}.`]} />
      ) : failed ? (
        <Notice
          kind="trouble"
          headline="Today's read is unavailable right now."
          lines={[`The figures below are still ${weekday}'s.`]}
          facts={[lastGood]}
        />
      ) : stale && solo ? (
        // Solo has no writer and checks nothing: it works its figures out from Yahoo's daily closes, so a read a
        // session behind means those closes are not in for enough names yet (walk fault 8, 20 Dec). It says so.
        <Notice
          kind="caution"
          headline={`No figures for ${dayLabel(last)} yet.`}
          lines={[`The figures below are from ${dayLabel(read.session)}.`, `Yahoo Finance has not sent ${dayLabel(last)}'s closes for enough of the names yet.`]}
          facts={[SOLO_STALE_READ_NOTE]}
        />
      ) : stale ? (
        // Names the session whose read is missing and the one shown, so it agrees with Home's day. Amber, never red: nothing broke.
        <Notice kind="caution" headline={`No checked read for ${dayLabel(last)} yet.`} lines={[`The figures below are from ${dayLabel(read.session)}.`]} facts={[STALE_READ_NOTE]} />
      ) : closed ? (
        <Notice headline="No US session today." lines={[`These are ${weekday}'s figures.`]} facts={next ? [`Next session ${dayLabel(next)}, 9:30am New York`] : undefined} />
      ) : null}
      {read?.updatedAt && <p className="text-xs text-ink-3">Figures updated with the final volume, {dayLabel(localDayIso(new Date(read.updatedAt), 'Australia/Sydney'))}.</p>}
      {read && !view && <FigureGrid figures={read.figures} />}
      <SessionRows closed={closed} view={view} readRow={read?.prose ? <ReadRow read={read} closed={closed} /> : null}>
        {children}
      </SessionRows>
      {afterRows}
      <details className="text-xs leading-relaxed text-ink-3">
        <summary className="min-h-[44px] cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          Daily closes: Yahoo Finance{computedAt && <>, read <LocalTime iso={computedAt} /></>} · Research,&nbsp;not&nbsp;advice · <span className="text-blue-info underline underline-offset-2">How it works</span>
        </summary>
        <div className="space-y-2 text-sub text-ink-2">
          <p>{PILOT_OPENING}</p>
          <p>The US session covers the names in this read, which can be fewer than the names the scan scores.</p>
          {solo ? (
            <>
              <p>This copy works the figures out itself from Yahoo Finance daily prices.</p>
              <p>No model writes commentary here.</p>
            </>
          ) : read && writerLabel(read) ? (
            // Who wrote this one, and that its figures were checked.
            <p>{writerLabel(read)}</p>
          ) : (
            <>
              <p>An open-source model writes the commentary.</p>
              <p>Lyra checks its figures against the engine before publication.</p>
            </>
          )}
          {read && <p>{solo ? 'Prices worked out ' : 'Read published '}<LocalTime iso={read.publishedAt} />.</p>}
          {read?.proseNote && !read.prose && <p>{read.proseNote}</p>}
          {coverage}
          {read && view && <FigureGrid figures={read.figures} />}
        </div>
      </details>
    </section>
  );
}

export function FigureGrid({ figures }: { figures: PublishedRead['figures'] }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {figures.map((block) => (
        <div key={block.title} className={`${panelClass} space-y-1.5 p-3`}>
          <h3 className="text-sm font-semibold text-ink">{block.title}</h3>
          <ul className="space-y-1">
            {block.lines.map((line, index) => (
              <li key={index} className="text-xs leading-relaxed text-ink-muted">
                {line}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
