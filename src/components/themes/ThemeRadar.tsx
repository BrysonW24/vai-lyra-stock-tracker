'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Atom, Banknote, Bot, BrainCircuit, CalendarClock, CircleAlert, Cpu, Gem, Network, Orbit, Rocket, RotateCw, Shield, ShieldCheck, Sun, Zap, type LucideIcon } from 'lucide-react';
import { Action, ICON, IconTile, ListCard, Notice, ScoreChip } from '@/components/ScreenKit';
import { Chips, PageHeader, Segmented } from '@/components/ScreenKitForms';
import { NoFiguresYet } from '@/components/market/NoFiguresYet';
import { TurningCard } from '@/components/themes/TurningCard';
import type { TurningRead } from '@/lib/market/turning-read';
import { capitalAmount, capitalEventSource, capitalEventWords, getThemeCompanies, themeStageLine, type Theme, type CapitalEvent } from '@/lib/world-radar';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { writtenDay } from '@/lib/local-day';

const ICONS: Record<string, LucideIcon> = {
  'agi-infrastructure': BrainCircuit, 'space-economy': Rocket, 'power-grid': Zap,
  'nuclear-uranium': Atom, semiconductors: Cpu, 'critical-minerals': Gem,
  'defence-drones': Shield, 'robotics-automation': Bot, cybersecurity: ShieldCheck,
  'quantum-computing': Orbit, 'fusion-energy': Sun,
};

/** The page carries the name the menu opens it by (nav-pages.ts). explore-themes.html still heads it World Radar, the name it had before. */
const TITLE = 'Themes';

/** The count opens the sentence, so it is a word, as the render writes "Eleven themes"; digits past twenty. */
const COUNT_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'];
const themesSub = (count: number) => `${COUNT_WORDS[count] ?? count} ${count === 1 ? 'theme and the companies in it' : 'themes and the companies in them'}`;

/** "Nuclear and Uranium", as the render writes the research's "Nuclear & Uranium". */
const themeWords = (name: string) => name.replace(/\s*&\s*/g, ' and ');
const sentenceStart = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** A news row's day, as the render writes it: "2 Jun" in the year the research was written, "3 Nov 2025" in any other. */
const RESEARCH_YEAR = RESEARCH_AS_OF.match(/\d{4}/)?.[0] ?? '';
const newsDay = (date: string) => (RESEARCH_YEAR && date.startsWith(RESEARCH_YEAR) ? writtenDay(date).replace(/ \d{4}$/, '') : writtenDay(date));

/** The news rows the render shows before Show more. The page holds only the newest few, so the button never says all. */
const NEWS_SHOWN = 3;

type Sort = 'confidence' | 'capitalFlow' | 'crowdingRisk';
const OPTIONS: { value: Sort; label: string }[] = [
  { value: 'confidence', label: 'Highest score' }, { value: 'capitalFlow', label: 'Most capital' }, { value: 'crowdingRisk', label: 'Least crowded' },
];

export function ThemeRadar({ themes, newest = [], turning = { status: 'none' }, source }: {
  themes: Theme[];
  newest?: CapitalEvent[];
  turning?: TurningRead;
  /** Where the list's research is from. The Turning chart has a source line of its own. */
  source?: ReactNode;
}) {
  const [view, setView] = useState<'list' | 'turning'>('list');
  const [sort, setSort] = useState<Sort>('confidence');
  const [allNews, setAllNews] = useState(false);
  const sorted = [...themes].sort((a, b) => sort === 'crowdingRisk' ? a[sort] - b[sort] : b[sort] - a[sort]);
  const label = sort === 'crowdingRisk' ? 'Crowding' : sort === 'capitalFlow' ? 'Capital' : 'Confidence';
  // With nothing read there is no count to give, so the head has no sub line.
  if (!themes.length) return (
    <>
      <PageHeader title={TITLE} backHref="/" />
      <Notice kind="trouble" icon={CircleAlert} headline="Data unavailable" lines={['Lyra could not read the themes.', 'Nothing is shown in its place.']} />
      <Action quiet wide onClick={() => window.location.reload()}>
        <RotateCw aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0" />
        Try again
      </Action>
    </>
  );
  return (
    <>
      {/* What each score means now sits by How it scores on the opened theme, where all six are shown. */}
      {/* The render heads the list with a back arrow, as the other Discover lists have: it goes Home. */}
      <PageHeader title={TITLE} sub={themesSub(themes.length)} backHref="/" />
      {/* No database here (Solo): there will never be figures, so there is no switch. */}
      {turning.status === 'none' ? null : (
        <Segmented label="Show the themes as" value={view} onChange={setView} options={[{ value: 'list', label: 'List' }, { value: 'turning', label: 'Turning' }]} />
      )}
      {view === 'turning' ? (
        turning.status === 'ok' && turning.turning ? <TurningCard turning={turning.turning} /> : turning.status !== 'failed' ? <NoFiguresYet name="Ahead or behind, and turning" /> : (
          <Notice kind="trouble" icon={CircleAlert} headline="Data unavailable" lines={["Lyra could not read the themes' prices.", 'Nothing is shown in its place.']} />
        )
      ) : (
      <>
      {/* One sentence to a line, the house rule (lyra-ux/PATTERNS.md): the render runs the two together. */}
      <Notice kind="caution" icon={CalendarClock} headline={`Written research to ${RESEARCH_AS_OF}`} lines={['Not a live feed.', 'Theme scores are research scores.']} />
      <div className="min-w-0 overflow-x-auto pb-1 [&>div]:flex-nowrap [&_button]:shrink-0 [&_button]:px-[10px]">
        <Chips<Sort> label="Order themes" value={sort} options={OPTIONS} onChange={setSort} />
      </div>
      <div className="grid min-w-0 grid-cols-1 items-start gap-[12px] lg:grid-cols-2">
        <div className="min-w-0 space-y-[12px]">
          <ListCard label={`Themes by ${label.toLowerCase()}`}>
            {/*
              Every theme, with no "Show all": the render stops at six, which hid a theme whenever the chosen order
              put it seventh or later (Cybersecurity under Most capital and Least crowded). The founder asked for it
              to be there (24 Dec 2026), and eleven rows are one short list.
            */}
            {sorted.map((theme) => {
              const companies = getThemeCompanies(theme.slug).length;
              return (
                <li key={theme.slug} className="border-b border-line last:border-0">
                  <Link href={`/themes/${theme.slug}`} className="flex min-h-11 items-center gap-[10px] py-[10px] hover:bg-well">
                    <IconTile group="discover" icon={ICONS[theme.slug] ?? Network} row />
                    <span className="min-w-0 flex-1 break-words">
                      <span className="block text-body font-semibold leading-tight text-ink">{themeWords(theme.name)}</span>
                      {/* The render's second line: the stage and the count as plain words, with no tag. */}
                      <span className="mt-0.5 block text-xs text-ink-3">{themeStageLine(theme.maturity, companies)}</span>
                      <span className="sr-only" data-testid="theme-score-scale">Research scores, 0 to 100, written up to {RESEARCH_AS_OF}</span>
                    </span>
                    <span className="sr-only">{label}</span>
                    {sort === 'crowdingRisk' ? <span className="rounded-cell bg-well px-2 py-1 font-mono text-sm font-semibold text-ink">{theme[sort]}</span> : <ScoreChip score={theme[sort]} />}
                  </Link>
                </li>
              );
            })}
          </ListCard>
        </div>
        <div className="min-w-0 space-y-[12px]">
        <ListCard title="Newest capital news">
          {newest.slice(0, allNews ? undefined : NEWS_SHOWN).map((event) => {
            const amount = capitalAmount(event.amountUsdM);
            const words = capitalEventWords(event);
            return (
              <li key={event.id} className="border-b border-line last:border-0">
                <details>
                  {/* The render's row: what happened, then the theme and who put the money in, then the day. Its source is on the row, and the full story opens under it. */}
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-[12px] py-[10px] hover:bg-well [&::-webkit-details-marker]:hidden">
                    <IconTile group="discover" icon={Banknote} row />
                    <span className="min-w-0 flex-1 break-words">
                      <span className="block text-body font-semibold leading-tight text-ink">
                        {amount ? (
                          <>
                            <span>{amount}</span>
                            {` ${words}`}
                          </>
                        ) : (
                          sentenceStart(words)
                        )}
                      </span>
                      <span className="mt-0.5 block text-xs text-ink-3">{themeWords(themes.find((t) => t.slug === event.theme)?.name ?? event.theme)} · {event.actor}</span>
                      <span className="mt-0.5 block text-xs text-ink-3">{capitalEventSource(event)}</span>
                    </span>
                    <time className="shrink-0 text-right text-body font-semibold text-ink" dateTime={event.date}>{newsDay(event.date)}</time>
                  </summary>
                  <p className="pb-3 text-sub text-ink-2">{event.summary}</p>
                </details>
              </li>
            );
          })}
          {!newest.length && <li className="py-3 text-sub text-ink-3">No capital events tracked yet.</li>}
        </ListCard>
        {newest.length > NEWS_SHOWN && <Action quiet wide onClick={() => setAllNews(!allNews)}>{allNews ? 'Show fewer' : `Show ${newest.length - NEWS_SHOWN} more`}</Action>}
        </div>
      </div>
      {source}
      </>
      )}
    </>
  );
}
