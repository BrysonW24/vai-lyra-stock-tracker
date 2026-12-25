'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { Ban, ChevronRight } from 'lucide-react';
import { MarkedText } from '@/components/MarkedText';
import { ICON, kitLabelClass } from '@/components/ScreenKit';
import { KIND_WORDS, stepsToday, type Route } from '@/lib/ai/system-map/routes';
import { ROUTES_AT } from './groups';
import { StateMark } from './marks';
import { StepTile } from './StepTile';

/** The half dot never stands alone: every step can work and the job still not be on for everyone. */
function Partial({ route, at }: { route: Route; at: string }) {
  return route.partial ? <span className={`${at} items-center gap-[6px] text-xs text-ink-2`}><StateMark state={route.state} small />{route.partial}</span> : null;
}

/** "9 of 13 steps work": what is true today, added up from the list. */
function Today({ route }: { route: Route }) {
  const today = stepsToday(route);
  if (route.state === 'planned') return <span className="hidden rounded-full bg-blue-tint px-[8px] py-[2px] text-blue-info lg:inline">Not built yet</span>;
  return (
    <span className="grid gap-[2px] text-right text-ink-3">
      <span>{today === route.steps.length ? `All ${today}` : `${today} of ${route.steps.length}`}<span className="sr-only lg:not-sr-only"> steps work</span></span>
      <Partial route={route} at="hidden lg:flex" />
    </span>
  );
}

/**
 * Every route as a row of small pictures, as paths-v2.html draws them. A tap on the row opens the route. On a
 * laptop each picture can be pressed too, and says under the row what happens there. On a phone the pictures
 * only show the shape of the route, because they are too small to press: the steps are a tap away.
 */
export function RouteRows({ routes }: { routes: Route[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const lists = [
    ['Running today', routes.filter((route) => route.state !== 'planned')],
    ['Not built yet', routes.filter((route) => route.state === 'planned')],
  ] as const;
  return (
    <div className="grid gap-[12px] lg:gap-0">
      {lists.map(([label, some], at) => (
        <section key={label} aria-label={label} className="grid gap-[8px]">
          <h2 className={`${kitLabelClass} lg:sr-only`}>{label}</h2>
          {/* One card on a laptop, as drawn; two on a phone. */}
          <ul className={`terminal-panel rounded-panel ${at === 0 ? 'lg:rounded-b-none lg:border-b-0' : 'lg:rounded-t-none'}`}>
            {some.map((route) => {
              const quiet = route.state === 'planned';
              const shown = route.steps.findIndex((_, step) => open === `${route.id}-${step}`);
              const step = route.steps[shown];
              return (
                <li key={route.id} className={`relative border-line px-[16px] hover:bg-well ${at === 1 ? 'border-t max-lg:first:border-t-0' : 'border-t first:border-t-0'}`}>
                  <div className="flex min-h-[60px] items-center gap-[12px] py-[8px] lg:gap-[16px] lg:py-0">
                    <div className="grid min-w-0 flex-1 gap-[6px] lg:flex lg:items-center lg:gap-[16px]">
                      <div className="flex items-baseline justify-between gap-[8px] lg:w-[200px] xl:w-[236px] lg:shrink-0">
                        <Link href={`${ROUTES_AT}/${route.id}`} prefetch={false} className={`-my-[4px] py-[4px] text-body font-semibold leading-[1.3] after:absolute after:inset-0 after:content-[''] ${quiet ? 'text-ink-2' : 'text-ink'}`}>
                          <MarkedText text={route.name} />{quiet ? <span className="sr-only">, not built yet</span> : null}
                        </Link>
                        <span className="shrink-0 text-xs lg:hidden"><Today route={route} /></span>
                      </div>
                      <span aria-hidden className="flex gap-[2px] lg:hidden">
                        {route.steps.map((one, index) => <StepTile key={index} kind={one.kind} quiet={quiet || one.coming} size="line" />)}
                      </span>
                      <Partial route={route} at="flex lg:hidden" />
                      <div className="relative z-10 hidden min-w-0 flex-1 items-center lg:flex">
                        {route.steps.map((one, index) => (
                          <Fragment key={index}>
                            {index ? <span aria-hidden className="pointer-events-none h-[2px] min-w-[4px] flex-1 bg-line-strong" /> : null}
                            <button
                              type="button"
                              aria-expanded={shown === index}
                              aria-label={`Step ${index + 1}, ${KIND_WORDS[one.kind].toLowerCase()}: ${one.title}${quiet || one.coming ? ', not built yet' : ''}`}
                              onClick={() => setOpen(shown === index ? null : `${route.id}-${index}`)}
                              className={`-mx-[4px] grid h-[44px] w-[44px] shrink-0 place-items-center rounded-control ${shown === index ? 'bg-blue-tint' : ''}`}
                            >
                              <StepTile kind={one.kind} quiet={quiet || one.coming} />
                            </button>
                          </Fragment>
                        ))}
                      </div>
                    </div>
                    <span className="hidden w-[140px] shrink-0 justify-end text-xs lg:flex"><Today route={route} /></span>
                    <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3 lg:hidden" />
                  </div>
                  <div aria-live="polite" className="hidden lg:block">
                    {step ? (
                      <p className="flex flex-wrap items-baseline gap-x-[8px] pb-[12px] text-sub text-ink-2 lg:pl-[216px] xl:pl-[252px]">
                        <b className="font-semibold text-ink"><MarkedText text={step.title} /></b>
                        <span><MarkedText text={step.line} /></span>
                        {step.by ? <span><MarkedText text={`Run by ${step.by}`} /></span> : null}
                        {quiet || step.coming ? <span className="text-blue-info">Not built yet</span> : null}
                        {step.stop ? <span className="flex items-center gap-[4px] text-negative"><Ban aria-hidden size={14} strokeWidth={ICON.stroke} className="shrink-0" />{step.stop}</span> : null}
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
