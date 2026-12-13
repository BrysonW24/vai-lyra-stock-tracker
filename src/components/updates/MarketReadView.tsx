import { PILOT_OPENING } from '@/lib/pilot';
import { AiGeneratedLabel } from '@/components/AiGeneratedLabel';
import type { PublishedRead } from '@/lib/updates/store';
import { paragraphs, readMayBeStale, sessionLabel, STALE_READ_NOTE, writerLabel } from '@/lib/updates/view';
import { pageTitleClass, panelClass, panelSoftClass } from '@/lib/ui';

/**
 * The market read, as published: the written read (when a model's passed every check) above the
 * figures it was written from. The figures are composed by code and are always there; the prose is
 * the part that can be missing, and when it is the page says why instead of leaving a gap.
 */
export function MarketReadView({ read, available, now = new Date() }: { read: PublishedRead | null; available: boolean; now?: Date }) {
  return (
    <section className="space-y-3">
      <header className="space-y-1">
        <h1 className={pageTitleClass}>Updates</h1>
        <p className="text-xs text-ink-muted">
          {PILOT_OPENING} A read of the last US session: what moved, and what it did to the setups. It covers the names in this read, which can be fewer than the names the scan scores. The figures come from the engine;
          the commentary is written by an open-source model and checked against them. Research, not advice.
        </p>
      </header>

      {!read ? (
        <div className={`${panelClass} p-4 text-sm text-ink-muted`}>
          {available
            ? 'No read has been published yet. One is written after each US session closes and appears here once it has been checked.'
            : 'Updates are not switched on for this deployment.'}
        </div>
      ) : (
        <>
          <h2 className="text-sm font-semibold text-ink">US session of {sessionLabel(read.session)}</h2>
          {readMayBeStale(read.session, now) && <p className={`${panelSoftClass} p-3 text-xs text-ink-muted`}>{STALE_READ_NOTE}</p>}

          {read.prose ? (
            <article className={`${panelClass} space-y-3 p-4`}>
              <AiGeneratedLabel size={12} />
              {paragraphs(read.prose).map((paragraph, index) => (
                <p key={index} className="text-sm leading-relaxed text-ink">
                  {paragraph}
                </p>
              ))}
              <p className="text-[11px] leading-relaxed text-ink-muted">{writerLabel(read)}</p>
            </article>
          ) : (
            <p className={`${panelSoftClass} p-3 text-xs text-ink-muted`}>{read.proseNote ?? 'Figures only for this session.'}</p>
          )}

          <FigureGrid figures={read.figures} />
        </>
      )}
    </section>
  );
}

export function FigureGrid({ figures }: { figures: PublishedRead['figures'] }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {figures.map((block) => (
        <div key={block.title} className={`${panelClass} space-y-1.5 p-3`}>
          <h3 className="text-xs font-semibold text-ink">{block.title}</h3>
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
