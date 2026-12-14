import { PILOT_OPENING } from '@/lib/pilot';
import { AiGeneratedLabel } from '@/components/AiGeneratedLabel';
import { Notice } from '@/components/ScreenKit';
import { OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { SessionRows } from '@/components/updates/SessionRows';
import type { PublishedRead } from '@/lib/updates/store';
import type { SessionView } from '@/lib/updates/session-view';
import { paragraphs, readMayBeStale, STALE_READ_NOTE, writerLabel } from '@/lib/updates/view';
import { sessionLabel } from '@/lib/world/text';
import { panelClass } from '@/lib/ui';
import type { ReactNode } from 'react';

/**
 * The market read, as published. With the session's facts to hand (`view`) the figures are drawn as
 * rows and the published blocks fold away; without them the blocks are shown as written. The prose
 * is the part that can be missing, and when it is the page says why instead of leaving a gap.
 */
export function MarketReadView({ read, available, view, now = new Date() }: { read: PublishedRead | null; available: boolean; view?: SessionView | null; now?: Date }) {
  const about = (
    <p>
      {PILOT_OPENING} A read of the last US session: what moved, and what it did to the setups. It covers the names in this read, which can be fewer than the names the scan scores. The figures come from the
      engine; the commentary is written by an open-source model and checked against them.
    </p>
  );
  return (
    <section className="space-y-3">
      <PageHeader title="Updates" sub={read ? `US session · ${sessionLabel(read.session)}` : undefined} />

      {!read ? (
        <>
          <div className={`${panelClass} p-4 text-sm text-ink-muted`}>
            {available
              ? 'No read has been published yet. One is written after each US session closes and appears here once it has been checked.'
              : 'Updates are not switched on for this deployment.'}
          </div>
          <ul className={`${panelClass} px-4`}>
            <OpeningRow name="About these figures">{about}</OpeningRow>
          </ul>
        </>
      ) : (
        <ReadBody read={read} view={view} now={now} about={about}>
          {read.prose ? (
            <ul className={`${panelClass} px-4`}>
              <OpeningRow name="Lyra's read" second={paragraphs(read.prose)[0]}>
                <div className="space-y-3">
                  <AiGeneratedLabel size={12} />
                  {paragraphs(read.prose).map((paragraph, index) => (
                    <p key={index} className="text-sm leading-relaxed text-ink">
                      {paragraph}
                    </p>
                  ))}
                  <p className="text-xs leading-relaxed text-ink-3">{writerLabel(read)}</p>
                </div>
              </OpeningRow>
            </ul>
          ) : (
            <p className="text-sm text-ink-2">{read.proseNote ?? 'Figures only for this session.'}</p>
          )}
        </ReadBody>
      )}
    </section>
  );
}

/** What a published read and Solo's own share: the stale note, the rows and the folded detail. */
export function ReadBody({ read, view, now, about, children }: { read: PublishedRead; view?: SessionView | null; now: Date; about: ReactNode; children?: ReactNode }) {
  return (
    <>
      {readMayBeStale(read.session, now) && <Notice headline={STALE_READ_NOTE} />}
      {view ? <SessionRows view={view} /> : <FigureGrid figures={read.figures} />}
      {children}
      <ul className={`${panelClass} px-4`}>
        {view ? (
          <OpeningRow name="Every figure">
            <FigureGrid figures={read.figures} />
          </OpeningRow>
        ) : null}
        <OpeningRow name="About these figures">{about}</OpeningRow>
      </ul>
    </>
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
