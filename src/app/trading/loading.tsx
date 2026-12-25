import { BrandLogo } from '@/components/BrandLogo';
import { LoadingWatchdog } from '@/components/LoadingWatchdog';
import { RailRoom } from '@/components/RailRoom';
import { PageHeader } from '@/components/ScreenKitForms';
import { SKELETON } from '@/components/phone/Figure';

const CARD = 'terminal-panel rounded-panel p-[16px]';
const bar = (size: string) => <span className={`block ${size} ${SKELETON}`} />;

/**
 * Live trading while it loads, as learn-live-trading-v3.html draws it: its name and "Switched off" are said
 * from the first moment, over grey outlines in the page's own shape. The page draws the app's header, so
 * this keeps only its height and the logo, as src/app/loading.tsx does.
 */
export default function TradingLoading() {
  return (
    <RailRoom testId="trading-loading" className="min-h-screen bg-ground text-ink">
      <div className="glass-chrome sticky top-0 z-20 border-b border-line" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex h-[64px] items-center gap-[12px] px-[16px] sm:h-14 sm:px-3 md:px-5 lg:group-data-[rail=no]/rail:h-[64px] lg:group-data-[rail=no]/rail:px-[16px]">
          <BrandLogo size={32} />
          <span aria-hidden className={`block h-11 flex-1 ${SKELETON}`} />
        </div>
      </div>
      <main aria-busy="true" className="mx-auto w-full max-w-[1120px] px-[16px] py-[12px] md:px-[24px] md:py-4">
        <div className="mx-auto max-w-xl space-y-[12px] xl:max-w-[1160px]">
          <PageHeader title="Live trading" sub="Switched off" backHref="/education" />
          <p role="status" className="sr-only">Loading the page</p>
          <div aria-hidden className="grid gap-[12px] xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:items-start xl:gap-[16px]">
            <div className="grid gap-[12px]">
              <div className={`${CARD} grid gap-[8px]`}>
                {bar('h-[12px] w-[30%]')}
                {bar('h-[38px] w-[30%]')}
                {bar('h-[12px] w-[40%]')}
                {bar('h-[4px] w-full')}
              </div>
              <div className={`${CARD} grid gap-[12px]`}>
                {bar('h-[20px] w-1/2')}
                {[0, 1, 2, 3, 4, 5, 6].map((gate) => <span key={gate} className={`block h-[40px] w-full ${SKELETON}`} />)}
              </div>
            </div>
            {bar('h-[44px] w-full')}
          </div>
          <LoadingWatchdog />
        </div>
      </main>
    </RailRoom>
  );
}
