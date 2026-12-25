import { BrandLogo } from '@/components/BrandLogo';
import { LoadingWatchdog } from '@/components/LoadingWatchdog';
import { RailRoom } from '@/components/RailRoom';
import { PageHeader } from '@/components/ScreenKitForms';
import { SKELETON } from '@/components/phone/Figure';
import { env } from '@/lib/env';

const CARD = 'terminal-panel grid gap-[12px] rounded-panel p-[16px]';
const accounts = Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const bar = (size: string) => <span className={`block ${size} ${SKELETON}`} />;

/**
 * Settings while it loads, as learn-settings-v3.html draws it: its name from the first moment, over grey
 * outlines of the count and the list. The page draws the app's header, so this keeps only its height and
 * the logo, as src/app/loading.tsx does.
 */
export default function SettingsLoading() {
  return (
    <RailRoom testId="settings-loading" className="min-h-screen bg-ground text-ink">
      <div className="glass-chrome sticky top-0 z-20 border-b border-line" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex h-[64px] items-center gap-[12px] px-[16px] sm:h-14 sm:px-3 md:px-5 lg:group-data-[rail=no]/rail:h-[64px] lg:group-data-[rail=no]/rail:px-[16px]">
          <BrandLogo size={32} />
          <span aria-hidden className={`block h-11 flex-1 ${SKELETON}`} />
        </div>
      </div>
      <main aria-busy="true" className="mx-auto w-full max-w-[1120px] px-[16px] py-[12px] md:px-[24px] md:py-4">
        <PageHeader backHref="/account/advanced" title={accounts ? 'Settings' : 'Scan list'} sub={accounts ? 'What Lyra scans' : undefined} />
        <p role="status" className="sr-only">Loading the page</p>
        <div aria-hidden className="mx-auto grid max-w-xl gap-[12px] xl:max-w-[1160px] xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:items-start xl:gap-x-[16px]">
          <div className={`${CARD} xl:order-2`}>
            {bar('h-[12px] w-[30%]')}
            {bar('h-[38px] w-1/2')}
            {bar('h-[12px] w-[60%]')}
            {bar('h-[8px] w-full')}
          </div>
          <div className={CARD}>
            {bar('h-[20px] w-[40%]')}
            {bar('h-[44px] w-full')}
            {[0, 1, 2, 3].map((row) => <span key={row} className={`block h-[52px] w-full ${SKELETON}`} />)}
          </div>
        </div>
        <LoadingWatchdog />
      </main>
    </RailRoom>
  );
}
