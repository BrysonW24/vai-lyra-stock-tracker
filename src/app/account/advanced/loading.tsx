import { LoadingWatchdog } from '@/components/LoadingWatchdog';
import { PageHeader } from '@/components/ScreenKitForms';
import { SKELETON } from '@/components/phone/Figure';

const CARD = 'terminal-panel rounded-panel p-[16px]';

/** Advanced while its scan list count is read: grey outlines in the page's own shape, so nothing jumps. */
export default function AdvancedLoading() {
  return (
    <div className="mx-auto max-w-xl space-y-[12px]">
      <PageHeader backHref="/account" title="Advanced" />
      <p role="status" className="sr-only">Loading Advanced</p>
      <div aria-hidden className={`${CARD} space-y-[16px]`}>
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex items-center gap-[12px]">
            <span className={`block h-[36px] w-[36px] ${SKELETON}`} />
            <span className={`block h-[16px] w-1/2 ${SKELETON}`} />
          </div>
        ))}
      </div>
      <div aria-hidden className={`${CARD} grid grid-cols-2 gap-[8px]`}>
        {[0, 1, 2, 3].map((tile) => (
          <span key={tile} className={`block h-[92px] ${SKELETON}`} />
        ))}
      </div>
      <LoadingWatchdog />
    </div>
  );
}
