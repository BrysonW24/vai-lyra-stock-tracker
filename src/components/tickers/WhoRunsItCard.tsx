'use client';

import { ArrowUpRight } from 'lucide-react';
import { useState } from 'react';
import { Action, HeadlineRow, ICON, NOTICE_LINK } from '@/components/ScreenKit';
import { ChartKeys, SplitBar } from '@/components/ScreenKitCharts';
import type { CompanyFacts } from '@/lib/ingestion/company-facts';
import { writtenDay } from '@/lib/local-day';
import { CompanyCard } from './CompanyCard';
import { BOUGHT, SOLD, footnoteLines, initials, linkedIn, monthStrip, photoSrc, photoToShow, readSpan, spanWords, tradeRows } from './who-runs-it';

const RUNS_TITLE = 'Who runs it';
const TRADES_TITLE = 'Who is buying and selling';

type Runs = NonNullable<CompanyFacts['runs']>;
type Insiders = NonNullable<CompanyFacts['insiders']>;

const Out = () => <ArrowUpRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="ml-[4px] shrink-0" />;

function Person({ runs, companyName, photo, onPhotoFailed }: { runs: Runs; companyName: string; photo: Runs['photo']; onPhotoFailed: () => void }) {
  const link = linkedIn(runs, companyName);
  return (
    <>
      <div className="flex items-center gap-[12px]">
        <span aria-hidden className="grid h-[56px] w-[56px] shrink-0 place-items-center overflow-hidden rounded-full bg-well text-body font-bold text-ink-2">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a small file on Wikimedia's own site; next/image would need Lyra to fetch and keep it.
            <img
              // A picture that failed before the page was ready never fires its error here, so it is checked once it is on the page.
              ref={(el) => {
                if (el && el.complete && el.naturalWidth === 0) onPhotoFailed();
              }}
              src={photoSrc(photo.file)}
              alt=""
              width={56}
              height={56}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-top"
              onError={onPhotoFailed}
            />
          ) : (
            initials(runs.name)
          )}
        </span>
        <span className="min-w-0">
          <b className="block break-words text-body font-semibold text-ink">{runs.name}</b>
          <span className="block break-words text-sub text-ink-2">
            {runs.coChief ? 'Co-chief executive' : 'Chief executive'} of {companyName}
          </span>
        </span>
      </div>
      <div className={runs.wikipediaUrl ? 'grid grid-cols-2 gap-[12px]' : 'grid'}>
        {runs.wikipediaUrl ? <Action href={runs.wikipediaUrl} external quiet wide>Wikipedia<Out /></Action> : null}
        <Action href={link.href} external quiet wide>{link.label}<Out /></Action>
      </div>
      <p className="text-small text-ink-3">
        <a href={runs.sourceUrl} target="_blank" rel="noopener noreferrer" className={NOTICE_LINK}>Named in an SEC filing on {writtenDay(runs.filed)}</a>
        {', and by '}
        <a href={runs.wikidataUrl} target="_blank" rel="noopener noreferrer" className={NOTICE_LINK}>Wikidata</a>
      </p>
    </>
  );
}

function Trades({ insiders }: { insiders: Insiders }) {
  const rows = tradeRows(insiders);
  if (rows.length === 0 && insiders.months.length === 0) {
    return (
      <ul>
        <HeadlineRow title="No buying or selling we could read" meta={`SEC filings, ${readSpan(insiders)}`} href={insiders.sourceUrl} external />
      </ul>
    );
  }
  return (
    <>
      <SplitBar {...monthStrip(insiders)} />
      <div className="flex flex-wrap items-center gap-x-[12px] text-small text-ink-2">
        <ChartKeys label="Colours in the strip" keys={[{ name: 'Bought', slot: BOUGHT }, { name: 'Sold', slot: SOLD }]} />
        <span>Filed {spanWords(insiders.from, insiders.to)}</span>
      </div>
      <ul>
        {rows.map((row) => (
          <HeadlineRow key={row.id} title={row.title} meta={row.meta} href={row.href} external value={row.value} valueNote={row.valueNote} />
        ))}
      </ul>
      {insiders.latest.some((trade) => trade.onPlan) ? <p className="text-small text-ink-3">On a plan means the sale was arranged in advance.</p> : null}
      {footnoteLines(insiders).map((line) => <p key={line} className="text-small text-ink-3">{line}</p>)}
    </>
  );
}

function PhotoCredit({ photo }: { photo: NonNullable<Runs['photo']> }) {
  return (
    <p className="break-words text-small text-ink-3">
      Photo: {photo.credit ? `${photo.credit}, ` : ''}
      {photo.licenceUrl ? <a href={photo.licenceUrl} target="_blank" rel="noopener noreferrer" className={NOTICE_LINK}>{photo.licence}</a> : photo.licence}
      {', via '}
      <a href={photo.pageUrl} target="_blank" rel="noopener noreferrer" className={NOTICE_LINK}>Wikimedia Commons</a>, cropped
    </p>
  );
}

/**
 * "Who runs it" with "Who is buying and selling", one card (mockups/ticker-v3.html, frames 1b and 3b). Either half
 * is left out when it is not known. The photo's credit shows only while the photo does.
 */
export function WhoRunsItCard({ companyName, runs, insiders }: { companyName: string; runs?: Runs; insiders?: Insiders }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const photo = photoFailed ? undefined : photoToShow(runs?.photo);
  return (
    <CompanyCard title={runs ? RUNS_TITLE : TRADES_TITLE}>
      {runs ? <Person runs={runs} companyName={companyName} photo={photo} onPhotoFailed={() => setPhotoFailed(true)} /> : null}
      {runs && insiders ? <h2 className="pt-[8px] text-body font-[650] text-ink">{TRADES_TITLE}</h2> : null}
      {insiders ? <Trades insiders={insiders} /> : null}
      {photo ? <PhotoCredit photo={photo} /> : null}
    </CompanyCard>
  );
}
