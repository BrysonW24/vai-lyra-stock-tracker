'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Atom, Bot, BrainCircuit, ChevronRight, Cpu, Gem, Network, Orbit, Rocket, Shield, ShieldCheck, Sun, Zap, type LucideIcon } from 'lucide-react';
import { Action, IconTile, ListCard, Notice, ScoreChip } from '@/components/ScreenKit';
import { Chips, PageHeader } from '@/components/ScreenKitForms';
import { HelpDrawer, type HelpTerm } from '@/components/education/HelpDrawer';
import { MATURITY_TONE, getThemeCompanies, type Theme, type CapitalEvent } from '@/lib/world-radar';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';

// Set both precision bounds so Node and browsers agree on whole amounts.
const capitalAmount = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 1,
});

const ICONS: Record<string, LucideIcon> = {
  'agi-infrastructure': BrainCircuit, 'space-economy': Rocket, 'power-grid': Zap,
  'nuclear-uranium': Atom, semiconductors: Cpu, 'critical-minerals': Gem,
  'defence-drones': Shield, 'robotics-automation': Bot, cybersecurity: ShieldCheck,
  'quantum-computing': Orbit, 'fusion-energy': Sun,
};

const TERMS: HelpTerm[] = [
  { term: 'Confidence', what: 'How convincing the written case for a theme was. Highest score ranks themes by confidence.' },
  { term: 'Price momentum', what: 'How strongly prices and participation were building across the companies.' },
  { term: 'Capital going in', what: 'How much money was moving into the theme through funds, investment and deals.' },
  { term: 'Policy support', what: 'How much government funding or regulation helped the theme.' },
  { term: 'Room for small companies', what: 'How much of the opportunity was still open to smaller companies.', moduleId: 'market-cap' },
  { term: 'Crowding', what: 'How widely the same view was shared. Higher scores indicate more crowding. Least crowded puts lower scores first.' },
  { term: 'News', what: 'How fast coverage of the theme was growing.' },
  { term: 'Stage', what: 'Where the theme was in its development when the research was written.' },
  { term: 'Bottlenecks', what: 'Inputs or suppliers that are hard to replace and could slow down the whole supply chain.' },
];

type Sort = 'confidence' | 'capitalFlow' | 'crowdingRisk';
const OPTIONS: { value: Sort; label: string }[] = [
  { value: 'confidence', label: 'Highest score' }, { value: 'capitalFlow', label: 'Most capital' }, { value: 'crowdingRisk', label: 'Least crowded' },
];

export function ThemeRadar({ themes, newest = [] }: { themes: Theme[]; newest?: CapitalEvent[] }) {
  const [sort, setSort] = useState<Sort>('confidence');
  const [all, setAll] = useState(false);
  const sorted = [...themes].sort((a, b) => sort === 'crowdingRisk' ? a[sort] - b[sort] : b[sort] - a[sort]);
  const label = sort === 'crowdingRisk' ? 'Crowding' : sort === 'capitalFlow' ? 'Capital' : 'Confidence';
  const count = 6;
  if (!themes.length) return (
    <>
      <PageHeader title="World Radar" />
      <Notice kind="trouble" headline="Data unavailable" lines={['Lyra could not read the themes.']} />
      <Action quiet onClick={() => window.location.reload()}>Try again</Action>
    </>
  );
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <PageHeader title="World Radar" sub={`${themes.length} themes and the companies in them`} />
        <HelpDrawer title="What the scores mean" ariaLabel="What the World Radar scores mean" terms={TERMS}
          intro={`These research scores run from 0 to 100. They were written up to ${RESEARCH_AS_OF}.`}
          footnote="Only the momentum part of a company score comes from the scanner." />
      </div>
      <Notice headline={`Written research to ${RESEARCH_AS_OF}`}
        lines={[`${label} scores run from 0 to 100. These are research scores, not live readings.`]} />
      <div className="min-w-0 overflow-x-auto pb-1 [&>div]:flex-nowrap [&_button]:shrink-0 [&_button]:px-[10px]">
        <Chips<Sort> label="Order themes" value={sort} options={OPTIONS} onChange={setSort} />
      </div>
      <div className="grid min-w-0 grid-cols-1 items-start gap-[12px] lg:grid-cols-2">
        <div className="min-w-0 space-y-[12px]">
          <ListCard label={`Themes by ${label.toLowerCase()}`}>
            {sorted.slice(0, all ? undefined : count).map((theme) => {
              const companies = getThemeCompanies(theme.slug).length;
              return (
                <li key={theme.slug} className="border-b border-line last:border-0">
                  <Link href={`/themes/${theme.slug}`} className="flex min-h-11 items-center gap-[10px] py-[10px] hover:bg-well">
                    <IconTile group="discover" icon={ICONS[theme.slug] ?? Network} row />
                    <span className="min-w-0 flex-1 break-words">
                      <span className="block text-body font-semibold leading-tight text-ink">{theme.name}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1 text-xs text-ink-3">
                        <span className={`rounded border px-1 capitalize ${MATURITY_TONE[theme.maturity]}`}>{theme.maturity}</span>
                        <span>· {companies} {companies === 1 ? 'company' : 'companies'}</span>
                      </span>
                      <span className="sr-only" data-testid="theme-score-scale">Research scores, 0 to 100, written up to {RESEARCH_AS_OF}</span>
                    </span>
                    <span className="sr-only">{label}</span>
                    {sort === 'crowdingRisk' ? <span className="rounded-cell bg-well px-2 py-1 font-mono text-sm font-semibold text-ink">{theme[sort]}</span> : <ScoreChip score={theme[sort]} />}
                    <ChevronRight aria-hidden size={16} className="shrink-0 text-ink-3" />
                  </Link>
                </li>
              );
            })}
          </ListCard>
          {themes.length > count && <Action quiet wide onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${themes.length}`}</Action>}
        </div>
        <ListCard title="Newest capital news">
          {newest.map((event) => (
            <li key={event.id} className="border-b border-line last:border-0">
              <details>
                <summary className="flex min-h-11 cursor-pointer items-start justify-between gap-3 py-[10px] hover:bg-well">
                  <span className="min-w-0 break-words">
                    <span className="block text-body font-semibold leading-tight text-ink">{event.actor}{event.beneficiary && ` → ${event.beneficiary}`}</span>
                    <span className="block text-xs text-ink-3">{themes.find((t) => t.slug === event.theme)?.name ?? event.theme} · {event.sourceName}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    {typeof event.amountUsdM === 'number' && <span className="block font-mono text-sub font-semibold text-ink">US{capitalAmount.format(event.amountUsdM * 1_000_000)}</span>}
                    <time className="block text-xs text-ink-3" dateTime={event.date}>
                      {new Date(event.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}
                    </time>
                  </span>
                </summary>
                <p className="pb-3 text-sub text-ink-2">{event.summary}</p>
              </details>
            </li>
          ))}
          {!newest.length && <li className="py-3 text-sub text-ink-3">No capital events tracked yet.</li>}
        </ListCard>
      </div>
    </>
  );
}
