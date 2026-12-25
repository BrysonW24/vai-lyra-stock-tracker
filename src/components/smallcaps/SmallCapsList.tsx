'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CalendarClock, CircleAlert, RotateCw, Search } from 'lucide-react';
import { Action, HeadlineFigure, ICON, ListCard, Notice, SourceLine, TickerRow } from '@/components/ScreenKit';
import { Chips, PageHeader } from '@/components/ScreenKitForms';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import type { SmallCapRow, SmallCapTheme } from '@/lib/small-caps-view';
import { panelClass } from '@/lib/ui';

/**
 * Small Caps (/small-caps), drawn to its render (mockups/explore-small-caps.html): the dated research
 * notice, how many names are on the shortlist, a chip per theme, and the top rows first. A row opens
 * the name at /small-caps/<symbol>. The research engine decides every score; this list only filters.
 */

const TOP = 5;
const ALL = 'all';
const SEVERAL = 'several';

export function SmallCapsList({ rows, themes, failed = false, fundNote, scan }: { rows: SmallCapRow[]; themes: SmallCapTheme[]; failed?: boolean; fundNote?: string; scan?: string }) {
  const router = useRouter();
  const [choice, setChoice] = useState(ALL);
  const [open, setOpen] = useState(false);
  // The heading is the menu's name, as on main, until the founder rules on the render's "Small Caps".
  const header = <PageHeader title="Small companies" sub="Small companies, by theme" backHref="/" />;

  if (failed) {
    return (
      <div className="space-y-3 pb-28 xl:pb-6">
        {header}
        <Notice kind="trouble" icon={CircleAlert} headline="Data unavailable" lines={['Lyra could not read the small company research.', 'Nothing is shown in its place.']} />
        <Action quiet wide onClick={() => router.refresh()}>
          <RotateCw aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0" />
          Try again
        </Action>
      </div>
    );
  }

  const choose = (next: string) => {
    setChoice(next);
    setOpen(false);
  };
  const shown = choice === ALL ? rows : choice === SEVERAL ? rows.filter((row) => row.several) : rows.filter((row) => row.theme === choice);
  const visible = open ? shown : shown.slice(0, TOP);
  const themeCount = new Set(rows.map((row) => row.theme)).size;
  const options = [
    { value: ALL, label: 'All themes' },
    ...themes.map((theme) => ({ value: theme.slug, label: theme.label })),
    { value: SEVERAL, label: 'Several signals' },
  ];

  return (
    <div className="space-y-3 pb-28 xl:pb-6">
      {header}
      {fundNote ? <Notice kind="caution" headline={fundNote} lines={['Fund backing may be missing from the names below.']} /> : null}
      {/* One sentence to a line, the house rule (lyra-ux/PATTERNS.md): the render runs the two together. */}
      <Notice kind="caution" icon={CalendarClock} headline={`Written research to ${RESEARCH_AS_OF}`} lines={['Not a live feed.', scan ? `Only the price part of a score is from ${scan}.` : "Scores are research scores, not today's scan."]} />
      {choice === ALL && rows.length > 0 ? (
        <section className={`${panelClass} p-4`}>
          <HeadlineFigure label="On the shortlist" value={String(rows.length)} note={`in ${themeCount} ${themeCount === 1 ? 'theme' : 'themes'}`} />
        </section>
      ) : null}
      {/* The render's chips: one row that scrolls sideways, the chosen theme first ("Fusion" in its third frame). */}
      <Chips label="Theme" value={choice} onChange={choose} options={options} oneRow />
      {shown.length === 0 ? (
        <>
          <Notice icon={Search} headline={choice === SEVERAL ? 'No names with several signals yet' : 'No names in this theme yet'} />
          <Action quiet wide onClick={() => choose(ALL)}>
            Show all themes
          </Action>
        </>
      ) : (
        <>
          <ListCard label="Small companies">
            {visible.map((row) => (
              <TickerRow key={row.symbol} symbol={row.symbol} company={`${row.name} · ${row.sub}`} score={row.score} href={`/small-caps/${row.symbol}`} prefetch={false} />
            ))}
          </ListCard>
          {!open && shown.length > TOP ? (
            <Action quiet wide onClick={() => setOpen(true)}>
              Show all {shown.length}
            </Action>
          ) : null}
          <SourceLine words={`Lyra research, written ${RESEARCH_AS_OF}`} />
        </>
      )}
    </div>
  );
}
