import { BrandLogo } from '@/components/BrandLogo';
import { LoadingWatchdog } from '@/components/LoadingWatchdog';
import { RailRoom } from '@/components/RailRoom';
import { PULSE_TWICE } from '@/components/phone/Figure';

/**
 * Global streaming fallback. Next renders this instantly (it is a tiny separate chunk)
 * while the requested route's server component + JS load, so navigation always shows an
 * immediate, on-brand response instead of a blank gap. Especially noticeable in dev,
 * where routes compile on demand.
 *
 * As system-states.html draws it: the skeleton moment, one figure card and one list in grey bars, under the
 * one line "Loading the page". The bars pulse twice and stop, and hold still when motion is reduced. After
 * eight seconds the watchdog adds its blue notice and Reload. A page that wants its own shape adds its own
 * loading.tsx beside its page.tsx. Each page draws the app's header and tabs, so this keeps the header's
 * height and the logo only.
 */
// Words are generic on purpose: this one screen stands in for every route.
const BAR = `block rounded-[6px] bg-well ${PULSE_TWICE}`;

function Bar({ className = '' }: { className?: string }) {
  return <span aria-hidden data-skeleton className={`${BAR} ${className}`} />;
}

const ROWS = [
  ['w-[58px]', 'w-[150px]'],
  ['w-[52px]', 'w-[118px]'],
  ['w-[64px]', 'w-[134px]'],
  ['w-[48px]', 'w-[126px]'],
] as const;

export default function Loading() {
  return (
    // From 1280 up the frame leaves room for the shell's rail where the page will draw it.
    <RailRoom testId="app-loading" className="min-h-screen bg-ground text-ink">
      <div className="glass-chrome sticky top-0 z-20 border-b border-line" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        {/* The daily view (no rail) keeps its 64px header from 1280 up, as the shell does. */}
        <div className="flex h-[64px] items-center gap-[12px] px-[16px] sm:h-14 sm:px-3 md:px-5 xl:group-data-[rail=no]/rail:h-[64px] xl:group-data-[rail=no]/rail:px-[16px]">
          <BrandLogo size={32} />
          <Bar className="h-11 flex-1 rounded-control" />
          <Bar className="h-11 w-11 rounded-full" />
        </div>
      </div>
      <main aria-busy="true" className="mx-auto grid max-w-3xl gap-[12px] px-[16px] py-[12px] md:px-5 md:py-4">
        {/* Three dots alone did not say what was happening, to the eye or to a screen reader (V5-064). */}
        <p role="status" className="text-sub text-ink-2">
          Loading the page
        </p>
        {/* Speaks for itself when the wait runs long, so it sits beside the line above, not inside it. */}
        <LoadingWatchdog />
        <div aria-hidden data-testid="loading-card" className="terminal-panel rounded-panel p-[16px]">
          <Bar className="h-3 w-[90px]" />
          <Bar className="mt-[10px] h-[34px] w-[150px] rounded-[8px]" />
          <Bar className="mt-[10px] h-3 w-[120px]" />
        </div>
        <ul aria-hidden data-testid="loading-list" className="terminal-panel divide-y divide-line rounded-panel">
          {ROWS.map(([name, line], index) => (
            <li key={index} className="flex min-h-[64px] items-center gap-[12px] px-[16px] py-[10px]">
              <Bar className="h-9 w-9 shrink-0 rounded-[10px]" />
              <span className="grid flex-1 gap-[7px]">
                <Bar className={`h-[14px] ${name}`} />
                <Bar className={`h-[10px] max-w-full ${line}`} />
              </span>
              <Bar className="h-7 w-11 shrink-0 rounded-[8px]" />
            </li>
          ))}
        </ul>
      </main>
    </RailRoom>
  );
}
