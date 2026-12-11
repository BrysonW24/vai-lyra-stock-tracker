import Link from 'next/link';
import { ArrowLeft, BellRing, Briefcase, ChevronRight, Globe, SlidersHorizontal, Star, Target, Wallet, type LucideIcon } from 'lucide-react';
import type { Beat } from '@/lib/onboarding-beat';
import { ListRow } from '@/components/phone/ListRow';

interface Choice {
  beat: Beat;
  icon: LucideIcon;
  title: string;
  support: string;
}

/**
 * "Change my setup" (board row 465, audit V4-147). Someone who has finished setup picks the ONE
 * answer they want to change. Each row opens that question on its own (`only=1`: the visit ends
 * after it, with no walk on to the next question), which saves only that answer and adds to a book
 * instead of replacing it.
 *
 * It is deliberately not the whole questionnaire again: that one starts from blank defaults and
 * example names, and finishing it would write those blanks over what the reader already saved.
 */
const CHOICES: Choice[] = [
  { beat: 'holdings', icon: Briefcase, title: 'What you own', support: 'Add a holding. The ones you saved stay.' },
  { beat: 'watchlist', icon: Star, title: 'Names to watch', support: 'Add a name. Your saved list stays.' },
  // Rows 514, 523, 451: every setup question can be skipped on the first run, so every one is here.
  { beat: 'markets', icon: Globe, title: 'Markets and company sizes', support: 'Pick the sizes to scan. A ticker you type joins your watchlist.' },
  { beat: 'profile', icon: Target, title: 'Goal and risk', support: 'Opens on the answers you gave.' },
  { beat: 'strategy', icon: SlidersHorizontal, title: 'How you pick a name', support: 'Choose the rules a setup is read against.' },
  { beat: 'capital', icon: Wallet, title: 'Money to invest', support: 'Opens on what you saved. Only this answer changes.' },
  { beat: 'alerts', icon: BellRing, title: 'Alerts', support: 'Opens on the alerts you chose.' },
];

export function ChangeSetupMenu({ soloMode }: { soloMode: boolean }) {
  // Solo delivers no background alerts, so there is no alert answer to change there.
  const choices = soloMode ? CHOICES.filter((choice) => choice.beat !== 'alerts') : CHOICES;
  return (
    <main className="mx-auto min-h-dvh w-full max-w-lg px-4 py-6">
      <Link href="/" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-2 transition hover:text-accent">
        <ArrowLeft size={16} aria-hidden /> Back to Lyra
      </Link>
      <h1 className="mt-2 text-xl font-semibold text-ink-title">Change my setup</h1>
      <p className="mt-1 text-base leading-relaxed text-ink-2">
        Pick the one thing you want to change. Everything else you saved stays as it is.
      </p>
      <ul className="terminal-panel mt-4 divide-y divide-line/70 overflow-hidden rounded-panel">
        {choices.map(({ beat, icon: Icon, title, support }) => (
          <ListRow
            key={beat}
            href={`/onboarding?beat=${beat}&only=1`}
            // A full load: the onboarding page reads its address once, on load, so a client-side
            // move from ?replay=1 left this list on screen and the row did nothing (V5B-122).
            reload
            leading={<Icon size={20} className="text-ink-3" aria-hidden />}
            title={title}
            support={support}
            supportWraps
            rawTrailing={<ChevronRight size={16} className="text-ink-3" aria-hidden />}
          />
        ))}
      </ul>
      <p className="mt-4 text-sm leading-relaxed text-ink-2">
        To edit or remove a holding, open{' '}
        <Link href="/portfolio" className="inline-flex min-h-11 items-center font-medium text-accent underline-offset-2 hover:underline">
          your portfolio
        </Link>
        .
      </p>
    </main>
  );
}
