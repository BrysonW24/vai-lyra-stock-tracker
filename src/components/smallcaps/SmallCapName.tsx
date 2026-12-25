import type { ReactNode } from 'react';
import { Action, ListCard, PlainRow, SourceLine } from '@/components/ScreenKit';
import { FactorCard } from '@/components/ScreenKitCards';
import { PageHeader } from '@/components/ScreenKitForms';
import { SourceLink } from '@/components/SourceLink';
import { WhatIsNewCard } from '@/components/tickers/WhatIsNew';
import { sourcesOf, type NewItem } from '@/components/tickers/what-is-new';
import { DAILY_SCORE_DAYS, type DailyScore } from '@/lib/daily-scores';
import { formatSharePrice, statusLabel } from '@/lib/format';
import { dayInWords } from '@/lib/local-day';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { noTickerPageWords, type TickerPageState } from '@/lib/scan-coverage';
import type { SmallCapDetail } from '@/lib/small-caps-view';

/** Said under the contracts: USAspending holds the defense department's own back for 90 days. */
const DEFENSE_IS_LATE = 'Defense contracts are published about 90 days late.';

/** A company's once-a-day read, or why there is none to show. */
export type LatestRead = DailyScore | 'none' | 'not lately' | 'unavailable';

/** With no row at all, a job that never ran and one that stopped look the same, so 'none' is worded to be true of both. */
const NO_READ = { none: 'No recent read', 'not lately': `No read in the last ${DAILY_SCORE_DAYS} days`, unavailable: 'Data unavailable' } as const;

/** Said with every price here: a small company's price is never shown without its risk. */
const PRICE_RISK = ['Shares in a company this small are easy to push up or down, and can be hard to sell.', 'The company may also issue more shares.'];

function LatestReadCard({ read }: { read: LatestRead }) {
  if (typeof read === 'string') {
    return (
      <ListCard label="Latest close">
        <PlainRow name="Latest close" value={NO_READ[read]} />
      </ListCard>
    );
  }
  return (
    <ListCard title="Read once a day" foot={read.close ? PRICE_RISK : undefined}>
      {read.close && read.currency ? <PlainRow name="Latest close" second={dayInWords(read.day)} value={formatSharePrice(read.close, read.currency)} /> : null}
      <PlainRow name="Setup" second={`From hourly prices, ${dayInWords(read.day)}`} value={statusLabel(read.status)} />
    </ListCard>
  );
}

/**
 * One small company opened from Small Caps (mockups/explore-small-caps.html, "A name opened"): its
 * research score over the six parts behind it, each in words with a bar, why it matters, the evidence,
 * then its value chain and its ticker page. The pages the backing was read from are linked under the evidence.
 * `news` is the stock page's own "What is new" rows, for the names with no stock page too. It is drawn straight above the
 * evidence, whose last line is the risk, and is left out when there is nothing to show. `latest` is the once-a-day read,
 * for a company outside the scan. `filings` is the company's own SEC filings, read after the page is drawn.
 */
export function SmallCapName({ detail, tickerPage, news = [], latest, filings }: { detail: SmallCapDetail; tickerPage: TickerPageState; news?: readonly NewItem[]; latest?: LatestRead; filings?: ReactNode }) {
  // Its price part names its own scan below, so the month is given to the written research alone.
  const scanned = detail.parts.some((part) => part.name === 'Price momentum' && part.share !== null);
  return (
    <div className="space-y-3 pb-28 xl:pb-6">
      <PageHeader title={detail.symbol} sub={detail.sub} backHref="/small-caps" />
      <FactorCard label="Research score" head={{ value: detail.score, line: scanned ? `Research to ${RESEARCH_AS_OF}, ${typeof latest === 'object' ? 'price read once a day' : 'price from the scan'}` : `Research score · ${RESEARCH_AS_OF}` }} factors={detail.parts} />
      {latest ? <LatestReadCard read={latest} /> : null}
      <section aria-labelledby="why-it-matters" className="terminal-panel rounded-panel px-[16px] pb-[16px] pt-[12px]">
        <h2 id="why-it-matters" className="text-body font-[650] text-ink">Why it matters</h2>
        <p className="mt-[8px] text-sub text-ink-2">{detail.why}</p>
      </section>
      <WhatIsNewCard items={news} foot={news.some((item) => item.kind === 'contract') ? [DEFENSE_IS_LATE] : undefined} />
      {detail.evidence.length ? (
        <ListCard title="Evidence">
          {detail.evidence.map((line) => (
            <PlainRow key={`${line.name}|${line.second ?? ''}`} name={line.name} second={line.second} value={line.value} />
          ))}
        </ListCard>
      ) : null}
      {detail.sources.length ? (
        <div className="flex flex-wrap gap-2">
          {detail.sources.map((source) => (
            <SourceLink key={source.href} name={source.name} href={source.href} readAt={source.checkedOn} readDay />
          ))}
        </div>
      ) : null}
      {filings}
      <Action quiet wide href={`/supply-chain?theme=${detail.themeSlug}`}>
        See its value chain
      </Action>
      {/* A button must lead somewhere: the ticker page only for a name the scan carries. */}
      {tickerPage === 'scanned' ? (
        <Action wide href={`/tickers/${detail.symbol}`}>
          Open {detail.symbol}
        </Action>
      ) : (
        <p className="text-sub text-ink-2">{noTickerPageWords(detail.symbol, tickerPage)}</p>
      )}
      <SourceLine words={[`Lyra research, written ${RESEARCH_AS_OF}`, ...sourcesOf(news)].join(' · ')} />
    </div>
  );
}
