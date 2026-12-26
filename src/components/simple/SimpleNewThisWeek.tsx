import Link from 'next/link';
import { CalendarPlus } from 'lucide-react';
import { SKELETON } from '@/components/phone/Figure';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { themePage } from '@/components/simple/SimpleThemes';
import { TryAgain } from '@/components/TryAgain';
import { dayLabel } from '@/lib/local-day';
import { readNewThisWeek, type NewThisWeek } from '@/lib/new-this-week';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { shortThemeLabel } from '@/lib/world/instruments';
import type { DashboardData } from '@/types/scanner';

/**
 * One tile: its figure, the drawn words under it, and the whole of it in words for a screen reader. A tile is a third
 * of a phone wide, so a long theme name is cut at its "and" on the tile and kept whole in `said`.
 */
interface WeekTile { href: string; figure: string; label: string; said: string }

/** "AI chain: power and cooling" as it reads after "New theme:": "AI power and cooling", "quantum". */
export function themeInWords(label: string): string {
  const words = label.replace(/^AI chain: /, 'AI ');
  return /^[A-Z]{2}/.test(words) ? words : words.charAt(0).toLowerCase() + words.slice(1);
}

/** The longest word a tile a third of a phone wide is known to hold. */
const WIDEST_WORD = 'Government'.length;

/**
 * The one new theme as the tile names it: "New theme: quantum", "New theme: cyber". A theme with a shorter name
 * (WORLD_THEME_SHORT) is written by it, in the same case as the others. Every theme Lyra has is named (a test holds
 * that). A later theme with a longer word than the tile holds, and no shorter name, is left to the
 * figure and "New theme": a word that long would run out of a tile a third of a phone wide, and the type is not made
 * smaller, cut with dots or broken to fit. A screen reader still hears it, and the tile opens it.
 */
export function newThemeLabel(theme: string): string {
  const name = themeInWords(shortThemeLabel(theme)).replace(/ and .*/, '');
  return name.split(/\s+/).some((word) => word.length > WIDEST_WORD) ? 'New theme' : `New theme: ${name}`;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function weekTiles({ smallCaps, contracts, themes, themesTo }: NewThisWeek): WeekTile[] {
  // The drawn words stay on one line beside the dash at 320, so the card is the height it is with figures. `said` is whole.
  const missing = (label: string, said = label) => ({ figure: '-', label, said });
  return [
    // One company opens its own page too: the list does not say which are newly turning up.
    { href: smallCaps?.length === 1 ? `/small-caps/${encodeURIComponent(smallCaps[0]!)}` : '/small-caps', ...(smallCaps ? { figure: String(smallCaps.length), label: 'Small caps turning up', said: `${count(smallCaps.length, 'small company', 'small companies')} newly turning up${smallCaps.length ? `: ${smallCaps.join(', ')}` : ''}` } : missing('Small caps did not load')) },
    { href: '/awards', ...(contracts !== null ? { figure: String(contracts), label: 'Government contracts', said: `${count(contracts, 'new US government contract', 'new US government contracts')} to companies Lyra follows, among the week's largest` } : missing('Contracts did not load', 'Government contracts did not load')) },
    // One new theme opens its own page. The list of themes does not say which are new.
    { href: themes?.length === 1 ? themePage(themes[0]!) : '/themes', ...(themes ? { figure: String(themes.length), label: themesTo ? `New themes to ${dayLabel(themesTo)}` : themes.length === 1 ? newThemeLabel(themes[0]!) : 'New themes', said: `${count(themes.length, 'theme', 'themes')} new in the top five by price${themesTo ? `, to ${dayLabel(themesTo)}` : ''}${themes.length ? `: ${themes.map(themeInWords).join(', ')}` : ''}` } : missing('Themes did not load')) },
  ];
}

const WAITING: Array<Pick<WeekTile, 'href' | 'label'>> = [
  { href: '/small-caps', label: 'Small caps turning up' },
  { href: '/awards', label: 'Government contracts' },
  { href: '/themes', label: 'New themes' },
];

/**
 * "New this week" on Home (home-v3.html, frame 1d): three counts, each opening its own page. The words under a figure
 * keep three lines on a phone whatever they say, so nothing below the card moves when the figures arrive. Under 375, the
 * width it is drawn at, a tile is a row of its own: a third of less is too narrow for "Government".
 */
export function SimpleNewThisWeek({ week }: { week?: NewThisWeek }) {
  const tiles: Array<Pick<WeekTile, 'href' | 'label'> & Partial<WeekTile>> = week ? weekTiles(week) : WAITING;
  // The reads that did not load, or the themes from an earlier read: the reader can ask again.
  const short = week && (week.themesTo || [week.smallCaps, week.contracts, week.themes].includes(null));
  return (
    <SimpleSection title="New this week" icon={CalendarPlus} group="discover" sub={week ? `Since ${dayLabel(week.since)}` : 'The last 7 days'} action={short ? <TryAgain small /> : undefined}>
      <ul aria-busy={!week} data-new-this-week className="grid gap-[8px] py-[4px] min-[375px]:grid-cols-3">
        {tiles.map(({ href, figure, label, said }) => (
          <li key={href} className="min-w-0">
            <Link href={href} prefetch={false} aria-label={said ?? label} className="flex h-full min-h-11 min-w-0 items-center gap-[12px] rounded-card border border-line bg-panel px-[12px] py-[8px] min-[375px]:block min-[375px]:p-[8px] min-[640px]:p-[12px]">
              {figure === undefined ? <span aria-hidden data-skeleton className={`block h-[1lh] w-[24px] shrink-0 text-title ${SKELETON}`} /> : <b className="block min-w-[24px] shrink-0 text-title font-bold tabular-nums tracking-[-0.01em] text-ink">{figure}</b>}
              <span data-week-label className="block text-small text-ink-3 min-[375px]:min-h-[3lh] min-[640px]:min-h-[2lh]">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="pb-[4px] pt-[4px] text-small text-ink-3">Scan and themes: Lyra · Contracts: USAspending</p>
    </SimpleSection>
  );
}

/** The card with its figures. A server piece inside Suspense, so Home never waits on its reads. */
export async function SimpleNewThisWeekLoader({ data }: { data: DashboardData }) {
  const db = await createSupabaseServerClient().catch(() => null);
  return <SimpleNewThisWeek week={await readNewThisWeek(db as Parameters<typeof readNewThisWeek>[0], data)} />;
}
