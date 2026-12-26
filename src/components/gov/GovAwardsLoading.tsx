import { LoadingBar, LoadingPart } from '@/components/LoadingBars';
import { PageHeader } from '@/components/ScreenKitForms';
import { AWARDS_SUB } from '@/components/gov/awards-words';

const CHIPS = ['w-[74px]', 'w-[78px]', 'w-[92px]', 'w-[70px]'] as const;
const ROWS = ['w-[170px]', 'w-[140px]', 'w-[186px]', 'w-[152px]'] as const;

/** Government contracts while USAspending is read: the real header, then this week's card, the count, the chips and four rows in grey. */
export function GovAwardsLoading({ title }: { title: string }) {
  return (
    <section className="grid min-w-0 grid-cols-1 gap-[12px]">
      <PageHeader title={title} sub={AWARDS_SUB} backHref="/" />
      <LoadingPart words="Reading USAspending">
        <div aria-hidden className="terminal-panel rounded-panel p-[16px]">
          <LoadingBar className="h-[14px] w-[110px]" />
          <LoadingBar className="mt-[10px] h-3 w-[170px]" />
          <LoadingBar className="mt-[24px] h-[34px] w-full" />
          <LoadingBar className="mt-[24px] h-[36px] w-full" />
        </div>
        <div aria-hidden className="terminal-panel rounded-card p-[16px]">
          <LoadingBar className="h-3 w-[110px]" />
          <LoadingBar className="mt-[10px] h-[34px] w-[70px]" />
          <LoadingBar className="mt-[10px] h-3 w-[90px]" />
        </div>
        <div aria-hidden className="flex gap-[6px] overflow-hidden pb-1">
          {CHIPS.map((width) => <LoadingBar key={width} className={`h-11 shrink-0 rounded-full ${width}`} />)}
        </div>
        <ul aria-hidden className="terminal-panel divide-y divide-line rounded-card px-[16px]">
          {ROWS.map((width) => (
            <li key={width} className="flex min-h-[64px] items-center gap-[10px] py-[12px]">
              <LoadingBar className="h-9 w-9 shrink-0 rounded-full" />
              <span className="grid min-w-0 flex-1 gap-[7px]">
                <LoadingBar className={`h-[14px] ${width}`} />
                <LoadingBar className="h-[10px] w-[120px]" />
              </span>
              <LoadingBar className="h-[14px] w-[56px] shrink-0" />
            </li>
          ))}
        </ul>
      </LoadingPart>
    </section>
  );
}
