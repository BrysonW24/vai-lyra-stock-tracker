import type { ReactNode } from 'react';
import { Layers } from 'lucide-react';
import { Notice } from '@/components/ScreenKit';
import { ThemeMap, type ThemeBlock } from '@/components/ScreenKitCharts';
import { SKELETON } from '@/components/phone/Figure';
import { Sentences } from '@/components/Sentences';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { TryAgain } from '@/components/TryAgain';
import { dayLabel, sessionDayWords, withinTheWeek } from '@/lib/local-day';
import { formatMove } from '@/lib/updates/flat-band';
import { WORLD_INSTRUMENTS, WORLD_THEMES } from '@/lib/world/instruments';
import { readThemeRanksOrLast, type ThemeRanks } from '@/lib/world/theme-ranks';

/**
 * The themes on the map: each one Lyra keeps closes for, under a name that fits its block on a 320 phone, and the
 * page it opens. The AI chain's own steps are parts of AI, not themes of their own, so they are not here.
 */
const THEMES = [
  { id: 'ai', name: 'AI', slug: 'agi-infrastructure' },
  { id: 'chips', name: 'Chips', slug: 'semiconductors' },
  { id: 'robotics', name: 'Robotics', slug: 'robotics-automation' },
  { id: 'cybersecurity', name: 'Cyber', slug: 'cybersecurity' },
  { id: 'quantum', name: 'Quantum', slug: 'quantum-computing' },
] as const;

/** The page that holds a theme, by the label the ranks give it. A step of the AI chain is part of AI's page. */
export function themePage(label: string): string {
  const id = Object.keys(WORLD_THEMES).find((theme) => WORLD_THEMES[theme] === label);
  const theme = THEMES.find((each) => each.id === id || (each.id === 'ai' && id?.startsWith('ai-')));
  return theme ? `/themes/${theme.slug}` : '/themes';
}

/**
 * Where the card's figures are from, said on the card: the closes Lyra's own job records each market day from Yahoo
 * Finance (`world_sessions`). Not the scan's prices, which Home's foot line names and this card does not use.
 */
export const THEME_SOURCE = 'Daily closes: Yahoo Finance';

/** How many companies the theme holds. The list's own count, so a missing close never moves a block. */
const holds = (theme: string) => WORLD_INSTRUMENTS.filter((instrument) => instrument.kind === 'stock' && instrument.themes?.includes(theme)).length;

/** Every theme, in the same place every time. One with too few closes for a figure is grey and says so. */
export function themeBlocks(ranks: Extract<ThemeRanks, { status: 'ok' }>): ThemeBlock[] {
  return THEMES.map(({ id, name, slug }) => {
    const move = ranks.themes.find((theme) => theme.theme === id)?.avg5d;
    return { name, weight: holds(id), move: move ?? 0, text: move === undefined ? 'Not read' : formatMove(move), href: `/themes/${slug}` };
  });
}

/**
 * The day the week ends on: "Week to Friday", or "Week to Thu or Fri" while New York's newest close is a day behind
 * Asia's. Always short enough for one line on a 320 phone in its widest font: a second line would push the rest of Home
 * down. The foot of the card says a week is five sessions.
 */
export function weekWords({ asOf, usAsOf }: Extract<ThemeRanks, { status: 'ok' }>, now?: Date): string {
  if (!usAsOf || usAsOf >= asOf) return `Week to ${sessionDayWords(asOf, now)}`;
  const [us, last] = [dayLabel(usAsOf), dayLabel(asOf)];
  if (withinTheWeek(usAsOf, now)) return `Week to ${us.slice(0, 3)} or ${last.slice(0, 3)}`;
  // Over a week old, as dates: "23 or 24 Dec", "30 Nov or 1 Dec".
  const [usDay, usMonth] = us.split(' ').slice(1);
  const [day, month] = last.split(' ').slice(1);
  return `Week to ${usDay}${usMonth === month ? '' : ` ${usMonth}`} or ${day} ${month}`;
}

/** The card is one height in every state, so nothing under it on Home moves when the figures arrive. */
function Frame({ sub, children, foot = true, old = false }: { sub: string; children: ReactNode; foot?: boolean; old?: boolean }) {
  return (
    <SimpleSection title="Themes this week" icon={Layers} group="discover" sub={sub} href="/themes" linkLabel="All themes" bare>
      <div className="border-t border-line px-[16px] py-[12px]">
        <div className="h-[288px]">{children}</div>
        <div className="relative mt-[8px]">
          <p aria-hidden={foot && !old ? undefined : true} className={`text-small text-ink-2 ${foot && !old ? '' : 'invisible'}`}>
            <Sentences plain headline="The average move over five sessions of the companies Lyra follows in each theme." lines={['A bigger block holds more of them.']} facts={[THEME_SOURCE]} />
          </p>
          {/* In the room of the longer words above, so the card stays one height. */}
          {old ? (
            <p role="status" className="absolute inset-0 text-small text-ink-2">
              <Sentences plain headline="The newest closes did not load." lines={['These are the last ones read.']} facts={[THEME_SOURCE]} />
            </p>
          ) : null}
        </div>
      </div>
    </SimpleSection>
  );
}

/** Home's "Themes this week" (home-v3.html): one block a theme, from the recorded closes the Telegram read uses. */
export function SimpleThemes({ ranks, now }: { ranks: ThemeRanks; now?: Date }) {
  const blocks = ranks.status === 'ok' ? themeBlocks(ranks) : [];
  if (ranks.status !== 'ok' || blocks.every((block) => block.text === 'Not read')) {
    return (
      <Frame sub="Five sessions" foot={false}>
        <div className="grid h-full content-center gap-[12px]">
          <Notice kind="trouble" headline="This week's closes did not load." lines={['Nothing is shown in their place.']} />
          <TryAgain />
        </div>
      </Frame>
    );
  }
  return (
    <Frame sub={weekWords(ranks, now)} old={ranks.old}>
      <ThemeMap label="Themes this week" blocks={blocks} tall />
    </Frame>
  );
}

/** A server piece inside Suspense, so Home never waits on its read. */
export async function SimpleThemesLoader() {
  return <SimpleThemes ranks={await readThemeRanksOrLast()} />;
}

export function SimpleThemesPending() {
  return (
    <Frame sub="Five sessions" foot={false}>
      <span className="sr-only">Reading the themes</span>
      <span aria-hidden data-skeleton className={`block h-full ${SKELETON}`} />
    </Frame>
  );
}
