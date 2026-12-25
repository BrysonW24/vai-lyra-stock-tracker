import type { ReactNode } from 'react';
import { LocalTime } from '@/components/LocalTime';
import { Action, Notice } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { TryAgain } from '@/components/TryAgain';
import { ExplainFacts } from '@/components/updates/ExplainFacts';
import { GroupBars, PulseCard, WorthALook } from '@/components/updates/OneRead';
import { SessionRows } from '@/components/updates/SessionRows';
import { dayLabel, localDayIso } from '@/lib/local-day';
import { closeOn, isTradingDay, shiftDay, US_MARKET_CALENDAR_END } from '@/lib/market-story/load';
import { PILOT_OPENING } from '@/lib/pilot';
import { splitSentences } from '@/lib/sentences';
import { EXPLAINED_SLOT_ID } from '@/lib/updates/explained-slot';
import type { SessionView } from '@/lib/updates/session-view';
import type { PublishedRead } from '@/lib/updates/store';
import { paragraphs, SOLO_STALE_READ_NOTE, STALE_READ_NOTE, writerLabel } from '@/lib/updates/view';
import { panelClass } from '@/lib/ui';

/** One stack of cards of the one read. With nothing in it, it takes no room. */
const STACK = 'grid grid-cols-[minmax(0,1fr)] gap-[12px] empty:hidden';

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
  /** The reader's own names, second on the page (`YourNames`). Left out, the card is not drawn. */
  names?: ReactNode;
  /** Worth a look for this session's figures. Left out, it is drawn without a price or a risk line. */
  worth?: (view: SessionView) => ReactNode;
  /** Where sources agree and what is next (`StoryParts`). Left out, they are not drawn. */
  story?: ReactNode;
}

/**
 * Updates as one read (updates-one-read-b-v3.html): the pulse, the reader's names, one setup worth a
 * look, the market by group, where sources agree and what is next, then one explanation behind
 * "Explain these facts" and the full read. The rows from the earlier page sit under them.
 * Only draw the figures from a matching session. Otherwise keep the original published blocks.
 */
export function MarketReadView({ read, available, failed, solo, view, computedAt, now = new Date(), children, coverage, afterRows, names, worth, story }: MarketReadProps) {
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
  // The read's own commentary, one sentence a line: the one explanation, behind Explain these facts.
  const sentences = read?.prose ? paragraphs(read.prose).flatMap(splitSentences) : [];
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
      {/* The checked explanation opens here, above the pulse, once it is asked for (ExplainFacts). */}
      <div id={EXPLAINED_SLOT_ID} className="empty:hidden" />
      {read && failed && <TryAgain />}
      {/*
        One column on a phone, in this order. On a laptop two fixed stacks side by side, 3 to 2, as the drawing's
        grid has them: the pulse and the reader's names on the left, the rest on the right. Fixed stacks and not
        balanced columns, so a card that arrives late or a button that goes never moves a card across.
      */}
      {read && (
        <div data-one-read className="grid grid-cols-[minmax(0,1fr)] items-start gap-[12px] xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div data-stack="left" className={STACK}>
            {view && <PulseCard view={view} />}
            {names}
          </div>
          <div data-stack="right" className={STACK}>
            {view && (worth ? worth(view) : <WorthALook view={view} />)}
            {view && <GroupBars view={view} />}
            {story}
            {sentences.length > 0 && <ExplainFacts sentences={sentences} />}
            {!solo && <Action quiet block href="/updates/read">Open the full read</Action>}
          </div>
        </div>
      )}
      <SessionRows view={view}>{children}</SessionRows>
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
