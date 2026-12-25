import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { MarkedText } from '@/components/MarkedText';
import { ICON, kitLabelClass } from '@/components/ScreenKit';
import type { Job } from '@/lib/ai/system-map/limits';
import { STATE_WORDS, type Group } from '@/lib/ai/system-map/parts';
import { MODELS_AT, PARTS_AT } from './groups';
import { StateMark } from './marks';

/** One colour a model, the same wherever it is drawn. */
const COLOUR: Record<string, string> = { 'gemma-4': 'bg-series-1', 'gpt-oss-120b': 'bg-series-2', 'qwen-3-8': 'bg-series-3', 'gpt-oss-20b': 'bg-series-4', 'small-gemma': 'bg-series-5' };
const GRID = 'lg:grid lg:grid-cols-[208px_repeat(4,minmax(0,1fr))_168px] lg:items-center lg:gap-[8px]';
const Dot = ({ id }: { id: string }) => <i aria-hidden className={`h-[10px] w-[10px] shrink-0 rounded-[3px] ${COLOUR[id] ?? 'bg-ink-3'}`} />;
const CHECKS = 'Checks what the first one wrote';
const nameIn = (models: Group, id: string) => models.items.find((item) => item.id === id)?.name ?? id;
const runsIt = (models: Group, id: string) => models.items.find((item) => item.id === id)?.by;

/**
 * Which model does which job. On a phone each job is one row to tap, with a dot for each model it asks. On a
 * laptop the order is spelled out across the row, and a model can be pressed too.
 */
export function Jobs({ label, jobs, models }: { label: string; jobs: Job[]; models: Group }) {
  return (
    <section aria-label={label} className="grid gap-[8px]">
      <h2 className={kitLabelClass}>{label}</h2>
      <div className="terminal-panel rounded-panel">
        <div aria-hidden className={`hidden border-b border-line px-[16px] py-[8px] text-xs text-ink-3 ${GRID}`}>
          <span>Job</span><span>Asked first</span><span>Then</span><span>Then</span><span>Then</span><span>If none answers</span>
        </div>
        <ul>
          {jobs.map((job) => (
            <li key={job.id} className={`relative flex min-h-[60px] items-center gap-[12px] border-b border-line px-[16px] py-[8px] last:border-b-0 hover:bg-well ${GRID}`}>
              <span className="flex min-w-0 flex-1 items-start gap-[8px]">
                {job.state === 'working' ? null : <span className="flex h-[21px] items-center"><StateMark state={job.state} /></span>}
                <span className="min-w-0">
                  <span className="block leading-[1.3]"><Link href={`${MODELS_AT}/${job.id}`} prefetch={false} className={`text-body font-semibold leading-[1.3] after:absolute after:inset-0 after:content-[''] ${job.state === 'working' ? 'text-ink' : 'text-ink-2'}`}>
                    <MarkedText text={job.name} />{job.state === 'working' ? null : <span className="sr-only">, {STATE_WORDS[job.state].toLowerCase()}</span>}
                  </Link></span>
                  <span className="block text-xs text-ink-3"><MarkedText text={job.line} /></span>
                </span>
              </span>
              <span aria-hidden className="flex shrink-0 gap-[4px] lg:hidden">{job.order.map((id) => <Dot key={id} id={id} />)}</span>
              <span className="hidden lg:contents">
                {job.order.map((id) => (
                  <Link key={id} href={`${PARTS_AT}/models/${id}`} prefetch={false} className={`relative z-10 flex min-h-[44px] min-w-0 items-center gap-[8px] rounded-control border border-line-strong bg-panel px-[10px] text-sub text-ink ${id === job.checks ? 'col-span-2 py-[6px]' : ''}`}>
                    <Dot id={id} />
                    {id === job.checks ? <span className="min-w-0 leading-[1.3]">{nameIn(models, id)}<span className="block text-xs font-normal text-ink-3">{CHECKS}</span></span> : nameIn(models, id)}
                  </Link>
                ))}
                <span className="col-start-6 text-sub text-ink-2">{job.none}</span>
              </span>
              <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3 lg:hidden" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Whose dot is whose, for a phone, where the rows have no room for the names. */
export function ModelKey({ models, ids }: { models: Group; ids: string[] }) {
  return (
    <ul aria-label="Key" className="flex flex-wrap gap-x-[14px] gap-y-[8px] text-xs text-ink-2 lg:hidden">
      {ids.map((id) => <li key={id} className="flex items-center gap-[6px]"><Dot id={id} />{nameIn(models, id)}</li>)}
    </ul>
  );
}

/** One job opened: the models it asks, in order, and what a reader gets when none answers. */
export function JobDetail({ job, models }: { job: Job; models: Group }) {
  const planned = job.state === 'planned';
  return (
    <>
      <section aria-label="Today" className="terminal-panel flex items-start gap-[12px] rounded-panel px-[16px] py-[12px]">
        <span className="flex h-[24px] items-center"><StateMark state={job.state} /></span>
        <div className="min-w-0">
          <p className="text-body font-semibold text-ink">{STATE_WORDS[job.state]}</p>
          <p className="text-sub text-ink-2"><MarkedText text={job.line} /></p>
        </div>
      </section>
      {job.order.length ? (
        <section aria-label="Who is asked" className="grid gap-[8px]">
          <h2 className={kitLabelClass}>Who is asked</h2>
          <ol className="terminal-panel rounded-panel px-[16px]">
            {job.order.map((id, at) => (
              <li key={id} className="border-b border-line last:border-b-0">
                <Link href={`${PARTS_AT}/models/${id}`} prefetch={false} className="flex min-h-[56px] items-center gap-[12px] py-[8px]">
                  <Dot id={id} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-semibold leading-[1.3] text-ink">{nameIn(models, id)}</span>
                    <span className="block text-xs text-ink-3">{!at ? 'Asked first' : id === job.checks ? CHECKS : 'If the one before does not answer'}</span>
                    {runsIt(models, id) ? <span className="mt-[2px] block text-xs text-ink-3"><MarkedText text={`Run by ${runsIt(models, id)}`} /></span> : null}
                  </span>
                  <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      <section aria-label={job.checks ? 'If either does not answer' : 'If none answers'} className="terminal-panel rounded-panel px-[16px] py-[12px]">
        <p className="text-body font-semibold text-ink">{planned ? 'If none answered' : job.checks ? 'If either does not answer' : 'If none answers'}</p>
        <p className="text-sub text-ink-2">{job.none}</p>
      </section>
    </>
  );
}
