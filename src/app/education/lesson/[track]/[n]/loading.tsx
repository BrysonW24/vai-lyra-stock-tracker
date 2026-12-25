import { BrandLogo } from '@/components/BrandLogo';
import { LoadingWatchdog } from '@/components/LoadingWatchdog';
import { RailRoom } from '@/components/RailRoom';
import { LessonHead } from '@/components/education/LessonHead';
import { SKELETON } from '@/components/phone/Figure';

const bar = (size: string) => <span className={`block ${size} ${SKELETON}`} />;

/**
 * A lesson while it loads (learn-lesson-visuals-1-9-b-v3.html): its name from the first moment, over the outline of its
 * picture, headline and reading. The page draws the app's header, so this keeps only its height and the logo, as
 * src/app/loading.tsx does.
 */
export default function LessonLoading() {
  return (
    <RailRoom testId="lesson-loading" className="min-h-screen bg-ground text-ink">
      <div className="glass-chrome sticky top-0 z-20 border-b border-line" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex h-[64px] items-center gap-[12px] px-[16px] sm:h-14 sm:px-3 md:px-5 lg:group-data-[rail=no]/rail:h-[64px] lg:group-data-[rail=no]/rail:px-[16px]">
          <BrandLogo size={32} />
          <span aria-hidden className={`block h-11 flex-1 ${SKELETON}`} />
        </div>
      </div>
      <main aria-busy="true" className="mx-auto w-full max-w-[1120px] px-[16px] py-[12px] md:px-[24px] md:py-4">
        <div className="mx-auto grid max-w-xl gap-[12px]">
          <LessonHead />
          <p role="status" className="sr-only">Loading the lesson</p>
          <div aria-hidden className="terminal-panel grid gap-[12px] rounded-card p-[16px]">
            {bar('h-[150px] w-full')}
            {bar('h-[24px] w-4/5')}
            {bar('h-[16px] w-full')}
            {bar('h-[16px] w-3/5')}
          </div>
          <LoadingWatchdog />
        </div>
      </main>
    </RailRoom>
  );
}
