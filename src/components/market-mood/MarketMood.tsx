import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { Action, ICON, Notice } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { TryAgain } from '@/components/TryAgain';
import { SKELETON } from '@/components/phone/Figure';
import { MoodArc, MoodRings } from '@/components/market-mood/MoodPictures';
import { MoodPastCard } from '@/components/market-mood/MoodPastCard';
import { dayLabel } from '@/lib/local-day';
import { BANDS, missing, PART_KEYS, PART_WORDS, PARTS_NEEDED, scored, sourcesOf, whyMissing, type Mood } from '@/lib/market-mood/mood';
import type { MoodPast, MoodRead } from '@/lib/market-mood/read';

const CARD = 'terminal-panel rounded-card p-[16px]';
const COUNT = ['None', 'One', 'Two', 'Three', 'Four', 'Five'];
/** On every card that shows the reading: it describes the day, and it gave no steady warning before past falls (mood.py). */
export const GAUGE_LINE = 'A mood gauge, not a signal to buy or sell.';

/** The reading and its parts on the left, where it has sat on the right: one column on a phone, which leaves the past out. */
function Columns({ children, past }: { children: ReactNode; past: ReactNode }) {
  return (
    <div className="grid gap-[12px] xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:items-start xl:gap-[16px]">
      <div className="grid gap-[12px]">{children}</div>
      <div className="hidden xl:block">{past}</div>
    </div>
  );
}

/** What each part asks and how they add up, one tap down. */
function HowItWorks() {
  return (
    <details className="group">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-[4px] text-small text-blue-info underline underline-offset-2 [&::-webkit-details-marker]:hidden">
        How it works
        <ChevronDown aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="group-open:rotate-180" />
      </summary>
      <section aria-label="How Market mood works" className={`${CARD} grid gap-[12px] text-sub text-ink-2`}>
        <h2 className="text-body font-semibold text-ink">What each part asks</h2>
        <ul className="grid gap-[12px]">
          {PART_KEYS.map((key) => (
            <li key={key}>
              <p className="font-semibold text-ink">{PART_WORDS[key].name}</p>
              <p>{PART_WORDS[key].asks}</p>
              <p className="text-small text-ink-3">{PART_WORDS[key].from}</p>
            </li>
          ))}
        </ul>
        <div className="grid gap-[4px]">
          <p>A part&apos;s score, 0 to 100, is the share of its own last three years that was lower than today.</p>
          <p>The mood is the plain average of those scores, taken before they are rounded.</p>
          <p>{`It needs at least ${PARTS_NEEDED} of the ${PART_KEYS.length} parts.`}</p>
        </div>
        <ul aria-label="The words for each reading" className="grid gap-[2px] text-small">
          {BANDS.map((word, step) => <li key={word}>{`${step * 20} to ${step === BANDS.length - 1 ? 100 : step * 20 + 19}: ${word}`}</li>)}
        </ul>
      </section>
    </details>
  );
}

/** One day's Market mood. With under four parts there is no reading, and the last one is offered under its own date. */
export function MarketMood({ mood, before, past, lastHref }: { mood: Mood; before: Mood | null; past: MoodPast | null; /** Opens `before`. */ lastHref?: string }) {
  const out = missing(mood);
  const source = <p className="text-small text-ink-3">{`Lyra's sum from ${sourcesOf(mood)} closes · parts shown rounded`}</p>;
  if (mood.reading === null) {
    return (
      <>
        <Columns past={<MoodPastCard past={past} />}>
          <Notice
            kind="caution"
            headline="No reading for this close"
            lines={[`${COUNT[out.length]} of the ${COUNT[mood.parts.length]!.toLowerCase()} parts could not be scored, and Lyra needs ${COUNT[PARTS_NEEDED]!.toLowerCase()}.`, ...(before ? [`The last reading was ${before.reading} on ${dayLabel(before.as_of)}.`] : [])]}
          />
          {before && lastHref ? <Action quiet wide href={lastHref}>{`Show ${dayLabel(before.as_of)}`}</Action> : null}
        </Columns>
        <div>
          {source}
          <HowItWorks />
        </div>
      </>
    );
  }
  return (
    <>
      <Columns past={<MoodPastCard past={past} />}>
        <section aria-label="The reading" className={CARD}>
          <MoodArc reading={mood.reading} />
          <p className="mt-[8px] text-sub text-ink-2">{GAUGE_LINE}</p>
        </section>
        <section aria-labelledby="mood-parts" className={`${CARD} grid gap-[12px]`}>
          <h2 id="mood-parts" className="text-body font-semibold text-ink">{out.length ? 'The parts' : 'The five parts'}</h2>
          <MoodRings parts={mood.parts} />
          {out.length ? <Notice headline={`From ${scored(mood).length} of ${mood.parts.length} parts.`} lines={out.map((part) => whyMissing(part, dayLabel))} /> : null}
          <p className={`text-sub text-ink-2 ${out.length ? '' : 'hidden xl:block'}`}>Part scores are shown rounded.</p>
        </section>
      </Columns>
      <div>
        {source}
        <HowItWorks />
      </div>
    </>
  );
}

export const MOOD_TITLE = 'Market mood';

/** The whole page under the app's header, in every state. `last` opens the newest day that has a reading. */
export function MoodScreen({ read, past, last = false, lastHref }: { read: MoodRead; past: MoodPast | null; last?: boolean; lastHref?: string }) {
  const newest = read.status === 'ok' ? read.latest : null;
  const mood = read.status === 'ok' && last && read.latest.reading === null && read.before ? read.before : newest;
  return (
    <>
      <PageHeader title={MOOD_TITLE} sub={mood ? `US shares · ${dayLabel(mood.as_of)} close` : 'US shares'} backFallback="/world" />
      {mood ? (
        <MarketMood mood={mood} before={read.status === 'ok' && mood === newest ? read.before : null} past={past} lastHref={lastHref} />
      ) : (
        <>
          {read.status === 'failed' ? (
            <>
              <Notice kind="trouble" headline="Market mood could not be read just now." lines={['Nothing is shown in its place.']} />
              <TryAgain />
            </>
          ) : (
            <Notice headline="There is no reading yet." lines={read.status === 'none' ? ['Market mood is not kept on this copy of Lyra.'] : ['Lyra works one out after each US close.']} />
          )}
          <HowItWorks />
        </>
      )}
    </>
  );
}

/** Grey outlines in the page's own shape. No number is shown until the real one arrives. */
export function MarketMoodOutline() {
  const bar = (size: string) => <span className={`block ${size} ${SKELETON}`} />;
  return (
    <div aria-hidden data-mood-outline>
      <Columns past={<div className={`${CARD} grid gap-[12px]`}>{bar('h-[20px] w-2/5')}{bar('h-[96px] w-full')}{bar('h-[96px] w-full')}</div>}>
        <div className={`${CARD} grid gap-[12px]`}>
          <span className={`mx-auto block aspect-[311/146] w-full max-w-[311px] ${SKELETON}`} />
          {bar('h-[12px] w-full')}
          {bar('h-[12px] w-3/5')}
        </div>
        <div className={`${CARD} grid gap-[12px]`}>
          {bar('h-[20px] w-2/5')}
          {bar('h-[64px] w-full')}
        </div>
      </Columns>
    </div>
  );
}
