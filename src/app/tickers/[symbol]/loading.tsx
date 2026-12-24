import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { BrandLogo } from '@/components/BrandLogo';
import { DemoConversionCta } from '@/components/DemoConversionCta';
import { LoadingWatchdog } from '@/components/LoadingWatchdog';
import { SKELETON } from '@/components/phone/Figure';
import { lookingAroundNow } from '@/lib/looking-around-server';
import { parseShortNav, parseViewMode, SHORT_NAV_COOKIE, VIEW_MODE_COOKIE } from '@/lib/view-mode';

/**
 * The ticker page while it loads, as ticker.html draws it: the cards hold their sizes with grey bars, so nothing
 * jumps when the figures arrive. Who, the price card, the two buttons, the score card and "What moves the score"
 * sit where the page puts them, in one column on a phone and two from 1024 up. The app's header is drawn by each
 * page, so this frame keeps only its height and the logo; the search and the tabs arrive with the page.
 */
function Bar({ className }: { className: string }) {
  return <span aria-hidden data-skeleton className={`block ${SKELETON} ${className}`} />;
}

function Card({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div aria-hidden data-testid={`loading-${label}`} className="terminal-panel rounded-panel p-[16px]">
      <Bar className="h-3 w-16" />
      <div className="mt-[10px] grid gap-[8px]">{children}</div>
    </div>
  );
}

/** The shell draws its 72px left rail from 1280 up everywhere but the daily view (simple, not short): AppShell's rule. */
async function hasRail(): Promise<boolean> {
  const jar = await cookies();
  const simple = parseViewMode(jar.get(VIEW_MODE_COOKIE)?.value) === 'simple';
  const short = simple && parseShortNav(jar.get(SHORT_NAV_COOKIE)?.value);
  return !(simple && !short);
}

export default async function TickerLoading() {
  // Where the page will have the rail, the cards start 72px in already, so they do not jump sideways on arrival.
  const rail = await hasRail();
  // A visitor's note is above the cards on the page, so it is above them here too.
  const start = await lookingAroundNow();
  return (
    <div data-testid="ticker-loading" className={`min-h-screen bg-ground text-ink ${rail ? 'xl:pl-[72px]' : ''}`}>
      <div className="glass-chrome sticky top-0 z-20 border-b border-line" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className={`flex h-[64px] items-center gap-[12px] px-[16px] sm:h-14 sm:px-3 md:px-5 ${rail ? '' : 'xl:h-[64px] xl:px-[16px]'}`}>
          <BrandLogo size={32} />
          <Bar className="h-11 flex-1 rounded-control" />
        </div>
      </div>
      <main aria-busy="true" className="px-[16px] py-[12px] md:px-5 md:py-4">
        <DemoConversionCta start={start} />
        <div className="grid gap-[12px] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start lg:gap-[16px]">
          <div className="contents lg:col-start-1 lg:row-start-1 lg:grid lg:min-w-0 lg:gap-[12px]">
            <div aria-hidden data-testid="loading-who" className="flex items-center gap-[12px]">
              <Bar className="h-11 w-11 rounded-full" />
              <div className="grid flex-1 gap-[6px]">
                <Bar className="h-5 w-24" />
                <Bar className="h-3 w-36" />
              </div>
            </div>
            <Card label="price">
              <Bar className="h-9 w-40" />
              <Bar className="h-4 w-44" />
              <Bar className="h-3 w-32" />
            </Card>
          </div>
          <div className="contents lg:col-start-2 lg:row-start-1 lg:grid lg:min-w-0 lg:gap-[12px]">
            <div aria-hidden data-testid="loading-actions" className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-[8px]">
              <Bar className="h-11 rounded-control" />
              <Bar className="h-11 rounded-control" />
            </div>
            <Card label="score">
              <Bar className="h-9 w-16" />
              <Bar className="h-3 w-40" />
              <Bar className="mt-[4px] h-4 w-56 max-w-full" />
              <Bar className="h-4 w-64 max-w-full" />
              <Bar className="h-4 w-48 max-w-full" />
            </Card>
            <Card label="drivers">
              {[0, 1, 2, 3].map((row) => (
                <div key={row} className="flex min-h-[36px] items-center justify-between gap-[12px]">
                  <Bar className="h-3 w-24" />
                  <Bar className="h-3 w-16" />
                </div>
              ))}
            </Card>
          </div>
        </div>
        {/* The one line a screen reader hears, and the reload help if the wait runs long (as src/app/loading.tsx). */}
        <div className="mt-[16px] grid justify-items-center gap-2">
          <p role="status" className="text-sub text-ink-2">
            Loading the page
          </p>
          <LoadingWatchdog />
        </div>
      </main>
    </div>
  );
}
