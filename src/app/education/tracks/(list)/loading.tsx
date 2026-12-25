import { BrandLogo } from '@/components/BrandLogo';
import { LoadingWatchdog } from '@/components/LoadingWatchdog';
import { RailRoom } from '@/components/RailRoom';
import { PageHeader } from '@/components/ScreenKitForms';
import { SKELETON } from '@/components/phone/Figure';

const CARD = 'terminal-panel grid gap-[12px] rounded-panel p-[16px]';

/**
 * The lessons while the page is fetched (learn-lessons-list-visual-d-v3.html): the name, over grey outlines in the list's
 * own shape, so nothing jumps. The page draws the app's header, so this keeps only its height and the logo, as
 * src/app/loading.tsx does.
 */
export default function LessonsLoading() {
  return (
    <RailRoom testId="lessons-loading" className="min-h-screen bg-ground text-ink">
      <div className="glass-chrome sticky top-0 z-20 border-b border-line" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex h-[64px] items-center gap-[12px] px-[16px] sm:h-14 sm:px-3 md:px-5 lg:group-data-[rail=no]/rail:h-[64px] lg:group-data-[rail=no]/rail:px-[16px]">
          <BrandLogo size={32} />
          <span aria-hidden className={`block h-11 flex-1 ${SKELETON}`} />
        </div>
      </div>
      <main aria-busy="true" className="mx-auto w-full max-w-[1120px] px-[16px] py-[12px] md:px-[24px] md:py-4">
        <div className="mx-auto max-w-xl space-y-[12px]">
          <PageHeader title="Lessons" backHref="/education" />
          <p role="status" className="sr-only">Loading the page</p>
          <div aria-hidden className={CARD}>
            <span className={`block h-[8px] w-full ${SKELETON}`} />
            <span className={`block h-[14px] w-2/5 ${SKELETON}`} />
          </div>
          <div aria-hidden className={CARD}>
            <span className={`block h-[18px] w-1/2 ${SKELETON}`} />
            <div className="grid grid-cols-2 gap-[8px]">
              {[0, 1, 2, 3].map((tile) => <span key={tile} className={`block h-[96px] ${SKELETON}`} />)}
            </div>
          </div>
          <LoadingWatchdog />
        </div>
      </main>
    </RailRoom>
  );
}
