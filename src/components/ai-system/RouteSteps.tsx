import { Ban } from 'lucide-react';
import { MarkedText } from '@/components/MarkedText';
import { ICON } from '@/components/ScreenKit';
import { KIND_WORDS, type Route } from '@/lib/ai/system-map/routes';
import { StepTile } from './StepTile';

/** One route opened: down the page on a phone, across it on a laptop. Each step says what happens and where it stops. */
export function RouteSteps({ route }: { route: Route }) {
  return (
    <ol className="terminal-panel grid rounded-panel p-[16px] lg:grid-cols-[repeat(auto-fill,minmax(128px,1fr))] lg:gap-x-[12px] lg:gap-y-[24px]">
      {route.steps.map((step, at) => {
        const quiet = route.state === 'planned' || step.coming;
        return (
          <li key={at} className="relative flex gap-[12px] pb-[16px] last:pb-0 lg:grid lg:content-start lg:gap-[8px] lg:pb-0">
            {at < route.steps.length - 1 ? <span aria-hidden className="absolute bottom-0 left-[17px] top-[36px] w-[2px] bg-line-strong lg:hidden" /> : null}
            <StepTile kind={step.kind} quiet={quiet} />
            <div className="min-w-0 self-center lg:self-start">
              <p className={`text-body font-semibold leading-[1.3] ${quiet ? 'text-ink-2' : 'text-ink'}`}><span className="sr-only">{KIND_WORDS[step.kind]}: </span><MarkedText text={step.title} /></p>
              <p className="text-xs text-ink-3"><MarkedText text={step.line} /></p>
              {step.by ? <p className="mt-[2px] text-xs text-ink-3"><MarkedText text={`Run by ${step.by}`} /></p> : null}
              {step.stop ? <p className="mt-[2px] flex items-start gap-[4px] text-xs text-negative"><Ban aria-hidden size={14} strokeWidth={ICON.stroke} className="mt-[2px] shrink-0" />{step.stop}</p> : null}
              {step.coming && route.state !== 'planned' ? <p className="mt-[2px] text-xs text-blue-info">Not built yet</p> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
