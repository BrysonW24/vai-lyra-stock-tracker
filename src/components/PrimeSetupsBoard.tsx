'use client';

import Link from 'next/link';
import { ChevronRight, Crosshair } from 'lucide-react';
import type { DashboardData, SignalRow } from '@/types/scanner';
import { hourlyMark } from '@/components/HourlyBarsMark';
import { Notice, Tag, TickerRow, ICON } from '@/components/ScreenKit';
import { DataLabel } from '@/components/phone/DataLabel';
import { PrimeSetupsHelp } from '@/components/PrimeSetupsHelp';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { derivePrimeSetups, risingNote, type PrimeSetup } from '@/lib/prime-setups';
import { changeText, isKnown, scoreText } from '@/lib/score-words';
import { scanFreshness } from '@/lib/scan-freshness';
import { relativeTime } from '@/lib/format';
import { scoreDayWords } from '@/lib/mark-price';

/** Home shows the top few; the radar's Setups list has the rest. */
const ROWS = 3;
/** The one place the card's total opens: the radar already on Setups. */
export const SETUPS_HREF = '/radar?show=setups';

/** Four segments, one per check. The words beside it say the same number; the segments only help the eye. */
function Meter({ on, closing }: { on: number; closing: boolean }) {
  return (
    <span className="inline-flex gap-[3px]" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <i key={i} className={`block h-[6px] w-[14px] rounded-[3px] ${i < on ? (closing ? 'bg-accent' : 'bg-positive') : 'bg-line-strong'}`} />
      ))}
    </span>
  );
}

function changeWords(signal: SignalRow): string {
  const said = changeText(signal.scoreDelta, signal.score);
  return said.startsWith('+') || said.startsWith('-') ? `${said} points` : said;
}

function SetupRow({ item }: { item: PrimeSetup }) {
  const signal = item.signal;
  const closing = item.tier !== 'prime';
  const rising = risingNote(signal, true);
  const reasons = item.reasons.length > 0 ? item.reasons.join(' · ') : 'Structure in place, momentum not yet confirming.';
  return (
    <TickerRow
      symbol={signal.symbol}
      company={signal.companyName === signal.symbol ? undefined : signal.companyName}
      value={scoreText(signal.score)}
      sub={changeWords(signal)}
      tone={!isKnown(signal.scoreDelta) ? 'flat' : signal.scoreDelta > 0 ? 'up' : signal.scoreDelta < 0 ? 'down' : 'flat'}
      href={`/tickers/${signal.symbol}`}
      prefetch={false}
      note={
        <span className="mt-1 block space-y-1" data-setup={item.tier}>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Tag kind={closing ? 'caution' : 'good'}>{closing ? 'Closing in' : 'Prime'}</Tag>
            <Meter on={item.confirming} closing={closing} />
            <span className="text-xs text-ink-2">{`${item.confirming} of 4 confirming`}</span>
            {hourlyMark(signal)}
          </span>
          <span className="block break-words text-xs text-ink-2">{reasons}</span>
          {rising ? <span className="block text-xs text-ink-3">{rising}</span> : null}
        </span>
      }
    />
  );
}

/**
 * Prime setups on Home (prime-setups-kit-look-v1.html): the strongest confirming setups and the names closing in,
 * three rows at most with prime first, each with its tier, "N of 4 confirming" and the engine's own plain reasons.
 * The total in the words under the title is every name the engine counts, and "See all" opens the radar already on
 * its Setups list, which holds exactly those names. Nothing is scored here: the engine decides, this draws it.
 */
export function PrimeSetupsBoard({
  signals,
  run,
  demo = false,
}: {
  signals: SignalRow[];
  /** The latest scan, for the stale label. */
  run?: DashboardData['latestRun'];
  /** The page is the sample tour: its scan time is not a real one. */
  demo?: boolean;
}) {
  const { prime, approaching, closingInTotal, primeTotal } = derivePrimeSetups(signals);
  const total = primeTotal + closingInTotal;
  const shown = [...prime, ...approaching].slice(0, ROWS);
  const shownPrime = shown.filter((item) => item.tier === 'prime');
  const shownClosing = shown.filter((item) => item.tier !== 'prime');

  const frame = (sub: string | undefined, children: React.ReactNode, label?: React.ReactNode) => (
    <SimpleSection title="Prime setups" icon={Crosshair} group="research" href={total > 0 ? SETUPS_HREF : '/radar'} linkLabel={total > 0 ? 'See all on the radar' : 'Open radar'} sub={sub} label={label} rows={shown.length > 0}>
      {children}
    </SimpleSection>
  );

  if (signals.length === 0) return frame('No scan yet today', null);

  const failed = run?.status === 'failed' || run?.status === 'skipped';
  const stale = !demo && run !== undefined && (failed || scanFreshness(run.finishedAt).stale);
  const label = signals.some((signal) => signal.sample) ? (
    <DataLabel kind="sample" phrase="Some setups are examples, not today's" />
  ) : stale ? (
    <DataLabel kind="stale" updatedAt={run?.finishedAt} phrase={[failed ? 'The last scan did not finish' : `Last scan ${relativeTime(run?.finishedAt ?? null)}`, scoreDayWords(signals)].filter(Boolean).join('. ')} />
  ) : undefined;

  const sub =
    total === 0
      ? 'Nothing prime or close right now'
      : primeTotal === 0
        ? `Nothing prime right now, ${closingInTotal} closing in`
        : `${primeTotal} worth a look, ${closingInTotal} closing in`;

  const groupLabel = (text: string) => <p className="pt-2 text-xs font-semibold text-ink-3">{text}</p>;

  return frame(
    sub,
    <>
      {total === 0 ? (
        <Notice headline="Nothing is prime right now" lines={['The radar is quiet.', 'Lyra does not force a setup.']} />
      ) : null}
      {primeTotal === 0 && total > 0 ? (
        <p className="pt-2 text-sm text-ink-2" data-nothing-prime>
          <span className="block font-semibold text-ink">Nothing is prime right now.</span>
          <span className="block text-xs text-ink-3">Lyra does not force a setup.</span>
        </p>
      ) : null}
      {shownPrime.length > 0 ? (
        <>
          {groupLabel('Worth a look now')}
          <ul data-prime-rows>
            {shownPrime.map((item) => (
              <SetupRow key={item.signal.symbol} item={item} />
            ))}
          </ul>
        </>
      ) : null}
      {shownClosing.length > 0 ? (
        <>
          {groupLabel('Closing in')}
          <ul data-closing-rows>
            {shownClosing.map((item) => (
              <SetupRow key={item.signal.symbol} item={item} />
            ))}
          </ul>
        </>
      ) : null}
      {total > 0 ? (
        <Link href={SETUPS_HREF} className="flex min-h-12 items-center justify-between border-t border-line text-sm font-semibold text-blue-info hover:underline" data-see-all>
          <span>{`See all ${total} on the radar`}</span>
          <ChevronRight size={ICON.small} strokeWidth={ICON.stroke} aria-hidden />
        </Link>
      ) : null}
      <div className="border-t border-line">
        <PrimeSetupsHelp asLink />
      </div>
      <p className="border-t border-line py-2 text-xs text-ink-3">
        <span className="block">Flags structure and momentum, never a buy or sell instruction.</span>
        <span className="block">Research only.</span>
      </p>
    </>,
    label,
  );
}
