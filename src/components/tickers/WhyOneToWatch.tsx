'use client';

import type { ReactNode } from 'react';
import { Gauge } from 'lucide-react';
import { Sentences } from '@/components/Sentences';
import { ListCard, PlainRow, ReasonTags, Tag } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { scanReasons } from '@/components/tickers/scan-reasons';
import { SCORE_TAG, STRONG_LINE, figuresShown, scoreDrivers, scoreRead, type TickerPageMode } from '@/lib/ticker-screen';
import { MESSAGE_SCORE_LINE, SCREEN_SCORE_LINE, TESTED_SCORE_LINE } from '@/lib/bar-basis';
import { isKnown } from '@/lib/score-words';
import type { WatchReason } from '@/lib/watch-reasons';
import type { SignalRow } from '@/types/scanner';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

const TITLE = 'Why it is one to watch';
const SCORE = "Lyra's score";

/** The card's grey tags: a contract and an insider's purchase first, then the scan's own reasons. Three show. */
export function WatchTags({ scan, sourced = [] }: { scan: readonly WatchReason[]; sourced?: readonly WatchReason[] }) {
  return <ReasonTags label="Reasons" reasons={[...sourced, ...scan]} />;
}

/**
 * "Why it is one to watch" as mockups/ticker-v3.html draws it (frames 1 and 2): the reasons as grey tags, then
 * the row "Lyra's score" with the number. The row opens to the band, the line it is judged against, the read in
 * sentences and "What moves the score". A name that is not one to watch has no reasons, so its card is the score
 * row alone. `ask` is the card's last row, "Ask about this". `tags` takes the place of the scan's own tags, for a page that also reads contracts and purchases.
 */
export function WhyOneToWatch({ signal, mode, tags, ask }: { signal: SignalRow; mode: TickerPageMode; tags?: ReactNode; ask?: ReactNode }) {
  const solo = mode === 'solo';
  const shown = figuresShown(signal, mode);
  const scan = scanReasons(signal, solo);
  const band = shown ? SCORE_TAG[signal.status] : undefined;
  const read = scoreRead(signal, solo);
  return (
    <ListCard title={scan.length > 0 ? TITLE : undefined} label={scan.length > 0 ? undefined : SCORE}>
      {scan.length > 0 ? <li className="pb-[8px] pt-[4px]">{tags ?? <WatchTags scan={scan} />}</li> : null}
      <OpeningRow name={SCORE} second="What the model reads" secondStays icon={Gauge} group="research" chevron="right" score={shown && isKnown(signal.score) ? signal.score : null}>
        <div className="grid gap-[8px]">
          <p className="flex flex-wrap items-center gap-[8px] text-sub text-ink-2">
            {band ? <Tag kind={band.kind}>{band.word}</Tag> : null}
            <span>{STRONG_LINE}</span>
          </p>
          {shown ? (
            <>
              <div className="text-sub leading-relaxed text-ink-2" data-testid="ticker-score-read">
                <Sentences headline={read[0]} lines={read.slice(1)} headlineClassName="font-semibold text-ink" />
              </div>
              <div data-testid="ticker-drivers">
                <h3 className="pt-[4px] text-body font-[650] text-ink">What moves the score</h3>
                <ul>
                  {scoreDrivers(signal, solo).map((row) => (
                    <PlainRow key={row.name} name={row.name} value={row.value} tone={row.tone} />
                  ))}
                </ul>
              </div>
              {signal.scoredOn === 'daily' && signal.sample !== true ? (
                <div data-score-prices className="text-sub leading-relaxed text-ink-2">
                  <p>{SCREEN_SCORE_LINE}</p>
                  {/* Solo sends no messages, so there is no second score to tell apart. */}
                  {solo ? null : <p>{MESSAGE_SCORE_LINE}</p>}
                  {solo ? null : <p>{TESTED_SCORE_LINE}</p>}
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </OpeningRow>
      {/* Beside the score and its Strong tag, on the first view: what the score has shown so far. */}
      {shown ? (
        <li>
          <ScoreLabel />
        </li>
      ) : null}
      {/* The row above already draws the line between them. */}
      {ask ? <li className="empty:hidden [&>ul]:border-t-0">{ask}</li> : null}
    </ListCard>
  );
}
