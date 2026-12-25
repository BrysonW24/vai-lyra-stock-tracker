import { BrandLogo } from '@/components/BrandLogo';
import { LoadingWatchdog } from '@/components/LoadingWatchdog';
import { RailRoom } from '@/components/RailRoom';
import { PULSE_TWICE } from '@/components/phone/Figure';

/**
 * The Model Lab while it loads, as learn-model-lab-v3.html draws it: the head, the notice, the question's
 * five rows with the data sources bar, and Run, in grey bars the size of what replaces them. The bars pulse
 * twice and stop, and hold still when motion is reduced, as the app's own loading screen does.
 */
function Bar({ className = '' }: { className?: string }) {
  return <span aria-hidden data-skeleton className={`block rounded-[6px] bg-well ${PULSE_TWICE} ${className}`} />;
}

export default function ModelLabLoading() {
  return (
    <RailRoom testId="model-lab-loading" className="min-h-screen bg-ground text-ink">
      <div className="glass-chrome sticky top-0 z-20 border-b border-line" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex h-[64px] items-center gap-[12px] px-[16px] sm:h-14 sm:px-3 md:px-5 lg:group-data-[rail=no]/rail:h-[64px] lg:group-data-[rail=no]/rail:px-[16px]">
          <BrandLogo size={32} />
          <Bar className="h-11 flex-1 rounded-control" />
          <Bar className="h-11 w-11 rounded-full" />
        </div>
      </div>
      <main aria-busy="true" className="mx-auto grid max-w-xl gap-[12px] px-[16px] py-[12px] md:px-5 md:py-4 lg:max-w-5xl">
        <div aria-hidden className="grid min-h-[44px] content-center gap-[6px]">
          <Bar className="h-[20px] w-[120px]" />
          <Bar className="h-[12px] w-[64px]" />
        </div>
        <p role="status" className="text-sub text-ink-2">
          Loading the page
        </p>
        <LoadingWatchdog />
        <Bar className="h-[64px] rounded-card" />
        <div className="grid gap-[12px] lg:w-1/2">
          <div aria-hidden className="terminal-panel grid gap-[12px] rounded-panel p-[16px]">
            <Bar className="h-[20px] w-[104px]" />
            {[0, 1, 2, 3].map((row) => (
              <Bar key={row} className="h-[44px]" />
            ))}
            <Bar className="h-[52px]" />
            <Bar className="h-[8px] rounded-full" />
          </div>
          <Bar className="h-[44px] rounded-control" />
        </div>
      </main>
    </RailRoom>
  );
}
