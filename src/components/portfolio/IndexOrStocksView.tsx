'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { GraduationCap, Info, Layers, ListChecks } from 'lucide-react';
import { HandsOver } from '@/components/HandsOver';
import { Action, EmptyState, HeadlineFigure, ListCard, Notice, PlainRow, SourceLine, Tag, TextAction, kitLabelClass } from '@/components/ScreenKit';
import { ChartKeys, ChartOutline, SplitBar, type ChartKey, type SplitPart } from '@/components/ScreenKitCharts';
import { OpeningRow, PageHeader, SpanSwitch } from '@/components/ScreenKitForms';
import { MoneyPairChart, PairBars, PairFigures, PairKeys, PairRows, signedWhole } from '@/components/ScreenKitPair';
import { Sentences } from '@/components/Sentences';
import { useIndexOrStocks } from '@/components/portfolio/use-index-or-stocks';
import { howItWorks } from '@/lib/how-it-works-links';
import { RATES_CREDIT } from '@/lib/market/aud-per-usd';
import { wholeMoneyNamed } from '@/lib/money-named';
import { dayOfWeekWords, nameList, signedPct } from '@/lib/portfolio-first-card';
import { FUND } from '@/lib/portfolio-frame';
import { ADD_PURCHASE_DATE_HREF, isPriced } from '@/lib/portfolio-totals';
import { priceSources, priceStampOf, sharedCloseDay } from '@/lib/price-as-of';
import { dayWords } from '@/lib/track-record';
import { heldWords, placeBack, wholesThatAdd, type HeldSplit, type IndexOrStocksPage, type MoneyLine, type NotCounted } from '@/lib/true-return/index-or-stocks-page';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

/**
 * "Index fund or stocks" (index-fund-or-stocks-b-v3.html): what the reader's companies made, beside the same money in
 * the fund over the same days. It states both and stops there: no winner, no colour on either side, nothing to buy.
 */

type PageOf<Kind extends IndexOrStocksPage['kind']> = Extract<IndexOrStocksPage, { kind: Kind }>;
type Seen = PageOf<'wait' | 'none' | 'funds' | 'compared'>;
type Span = '6M' | '1Y' | 'All';

const PANEL = 'terminal-panel rounded-panel px-4 py-[16px]';
const YOURS = 'Your companies';
/** By address alone: the lessons themselves are too large to load for one link. */
export const ACTIVE_OR_INDEX_HREF = '/education/lesson/how-markets-behave/active-or-index';

const sameMoney = (withDividends: boolean) => `Same money in the ${withDividends ? 'fund' : 'index'}`;
const theOther = (withDividends: boolean) => (withDividends ? 'The fund' : 'The index');

/** The spans the days can fill, and the switch between them. No switch where All is the only one. */
function useSpan(days: string[]) {
  const [span, setSpan] = useState<Span>('All');
  const starts: Array<{ value: Span; label: string; from: number | null }> = [
    { value: '6M', label: '6M', from: placeBack(days, 6) },
    { value: '1Y', label: '1Y', from: placeBack(days, 12) },
    { value: 'All', label: 'All', from: 0 },
  ];
  const options = starts.filter(({ from }) => from !== null);
  const from = options.find(({ value }) => value === span)?.from ?? 0;
  return { from, control: options.length > 1 ? <SpanSwitch label="Days on the chart" value={span} onChange={setSpan} options={options.map(({ value, label }) => ({ value, label }))} /> : null };
}

function Lines({ line, own, other, names, currency, what, keys }: {
  line: MoneyLine;
  own: number[];
  other: number[];
  names: [string, string];
  currency: string;
  /** What the lines measure, as a screen reader hears it. */
  what: string;
  /** What each line is, where the figures over the chart do not say. */
  keys?: ChartKey[];
}) {
  const { from, control } = useSpan(line.days);
  const first = dayWords(line.days[from]!);
  const last = dayWords(line.days.at(-1)!);
  const ends = `${names[0]} ${wholeMoneyNamed(own.at(-1)!, currency)}, ${names[1].charAt(0).toLowerCase()}${names[1].slice(1)} ${wholeMoneyNamed(other.at(-1)!, currency)}`;
  return (
    <div className="mt-[12px]">
      <MoneyPairChart
        own={own.slice(from)}
        other={other.slice(from)}
        days={[first, last]}
        currency={currency}
        label={`${what} from ${first} to ${last}: ${ends}.`}
        marks={line.marks.flatMap(({ at, kind }) => (at >= from ? [{ at: at - from, kind }] : []))}
      />
      {keys ? <ChartKeys label="The two lines" keys={keys} /> : null}
      {control ? <div className="mt-[4px]">{control}</div> : null}
    </div>
  );
}

function NotCountedCard({ rows }: { rows: NotCounted[] }) {
  if (!rows.length) return null;
  return (
    <ListCard label="Not counted">
      <OpeningRow name={`${rows.length} not counted`} icon={Info} group="practice">
        <ul>
          {rows.map(({ symbol, why, needsDate }) => (
            <li key={symbol} data-not-counted={symbol} className="flex min-h-[44px] items-center justify-between gap-[12px] border-b border-line py-[4px] last:border-b-0">
              <span className="min-w-0">
                <b className="block break-words text-sub font-semibold text-ink">{symbol}</b>
                <span className="block text-small text-ink-3">{why}</span>
              </span>
              {needsDate ? (
                <HandsOver to="purchase-date" symbol={symbol} className="inline-flex shrink-0">
                  <TextAction href={ADD_PURCHASE_DATE_HREF} label="Add date" ariaLabel={`Add a purchase date for ${symbol}`} />
                </HandsOver>
              ) : null}
            </li>
          ))}
        </ul>
      </OpeningRow>
    </ListCard>
  );
}

/** Without a page, where nothing could be read: the rules that hold whatever is held. */
function HowCard({ page }: { page?: Seen }) {
  const row = page?.kind === 'compared' ? page.row : null;
  const facts: Array<{ name: string; lines: string[] }> = [
    { name: 'The fund', lines: [`${FUND.USD.name} for US shares, ${FUND.AUD.name} for ASX shares.`] },
    { name: 'Same money, same days', lines: ['In the day you bought, out the day you sold.'] },
    { name: 'Index funds', lines: ['A short list of funds that follow a broad market.'] },
    ...(row
      ? [
          row.withDividends
            ? { name: 'Counted on both sides', lines: ['Dividends, before tax.'] }
            : { name: 'Dividends', lines: ['Left out on both sides, because some could not be read.', 'The index is used in place of the fund.'] },
        ]
      : []),
    ...(page?.rateDay ? [{ name: 'Exchange rates', lines: [`${RATES_CREDIT.name}, to ${dayOfWeekWords(page.rateDay)}.`, `${RATES_CREDIT.worked}.`] }] : []),
    ...(row ? [{ name: 'Held on average', lines: ['Bigger purchases count for more.', 'A sale ends its part.'] }] : []),
  ];
  return (
    <ListCard label="How this is counted">
      <OpeningRow name="How this is counted" icon={ListChecks}>
        <ul>
          {facts.map(({ name, lines }) => (
            <li key={name} className="border-b border-line py-[8px] last:border-b-0">
              <b className="block text-sub font-semibold text-ink">{name}</b>
              <p className="text-small text-ink-2"><Sentences plain headline={lines[0]!} lines={lines.slice(1)} /></p>
            </li>
          ))}
        </ul>
      </OpeningRow>
    </ListCard>
  );
}

const LessonRow = () => <PlainRow icon={GraduationCap} group="learn" name="Active or index" second="2 minute lesson" chevron href={ACTIVE_OR_INDEX_HREF} />;

/** Whose prices, and the day of each: one line where they all share it. */
export function sourceLines(funds: Seen['funds'], holdings: PortfolioHolding[]): string[] {
  const priced = holdings.filter(isPriced);
  const from = priceSources(priced);
  const day = sharedCloseDay(priced.map(priceStampOf));
  const days = [...new Set([...funds.map((fund) => dayOfWeekWords(fund.day)), ...(priced.length ? [day] : [])])];
  if (days.length === 1 && days[0] && (!priced.length || from === 'Yahoo Finance')) return [`Yahoo Finance closes, ${days[0]}`];
  return [
    ...funds.map((fund) => `${fund.name}: Yahoo Finance close, ${dayOfWeekWords(fund.day)}`),
    ...(priced.length ? [`Your shares: ${from}${day ? `, ${day}` : ''}`] : []),
  ];
}

function HoldCard({ split, currency }: { split: HeldSplit; currency: string }) {
  const raw = [split.indexFunds, split.companies, split.notCounted];
  const whole = wholesThatAdd(raw);
  const parts = (['Index funds', 'Companies', 'Not counted'] as const).flatMap((name, at) =>
    raw[at]! > 0 ? [{ name, share: raw[at]!, tone: ([0, 1, 'other'] as const)[at]!, text: whole[at] === 0 ? 'under 1%' : `${whole[at]}%` }] : [],
  );
  return (
    <section aria-label="What you hold" className="terminal-panel rounded-panel px-4 pt-[12px]">
      <h2 className="text-body font-[650] text-ink">What you hold</h2>
      <div className="mt-[12px]"><SplitBar label={parts.map(({ name, text }) => `${name} ${text}`).join(', ')} parts={parts.map(({ name, share, tone }): SplitPart => ({ name, share, tone }))} /></div>
      <div className="mt-[8px]"><ChartKeys label="What you hold, by kind" keys={parts.map(({ name, text, tone }): ChartKey => ({ name, value: text, slot: tone }))} /></div>
      <ul className="mt-[4px]">
        <PlainRow icon={Layers} name={nameList(split.names)} second="Bought on other days, not compared" value={wholeMoneyNamed(split.worth, currency)} />
      </ul>
    </section>
  );
}

function Compared({ page }: { page: PageOf<'compared'> }) {
  const { row, currency, line, companies } = page;
  const { gain, indexGain } = row.total;
  const other = sameMoney(row.withDividends);
  const yours = { name: YOURS, value: signedPct(row.yoursPct), money: signedWhole(gain, currency) };
  const theirs = { name: other, value: signedPct(row.indexPct), money: signedWhole(indexGain, currency) };
  // Rounded together, so the rows as printed add to the two figures as printed.
  const own = wholesThatAdd(companies.map((company) => company.gain));
  const fund = wholesThatAdd(companies.map((company) => company.indexGain));
  return (
    <>
      <div className="contents lg:grid lg:content-start lg:gap-3">
        <section aria-label="Made so far" className={PANEL}>
          <h2 className={kitLabelClass}>{page.part ? 'Made so far, part of your companies' : 'Made so far'}</h2>
          <div className="mt-[8px]"><PairFigures own={yours} other={theirs} drawn={line ? 'line' : 'bars'} /></div>
          {/* Always with the two figures, however long it was (Lyra-comms, 26 Dec 2026). */}
          <p className="mt-[8px] text-small text-ink-2"><Sentences plain headline={heldWords(page.heldDays, row.indexDate)} lines={['A short stretch says little about picking.']} /></p>
          {line ? (
            <Lines line={line} own={line.yours} other={line.fund} names={[YOURS, other]} currency={currency} what="Money made" />
          ) : (
            <>
              <PairBars own={gain} other={indexGain} label={`Money made: ${YOURS} ${yours.money}, ${other.toLowerCase()} ${theirs.money}`} />
              <p className="text-small text-ink-3">{dayWords(row.since)} to {dayWords(row.indexDate)}</p>
            </>
          )}
          <p className="mt-[8px] text-small text-ink-3">{row.indices.join(', ')}{row.withDividends ? '' : ', dividends left out'}</p>
        </section>
        <div className="order-2 empty:hidden"><NotCountedCard rows={page.notCounted} /></div>
        <div className="order-4"><HowCard page={page} /></div>
      </div>
      <div className="contents lg:grid lg:content-start lg:gap-3">
        <section aria-label="Company by company" className="order-1 terminal-panel rounded-panel px-4 pb-[12px] pt-[12px]">
          <h2 className="text-body font-[650] text-ink">Company by company</h2>
          <ul>
            <PairRows
              own="Yours"
              other={theOther(row.withDividends)}
              rows={companies.map((company, at) => ({
                symbol: company.symbol,
                note: company.sold ? 'Sold' : undefined,
                own: company.gain,
                other: company.indexGain,
                ownText: signedWhole(own[at]!, currency),
                otherText: signedWhole(fund[at]!, currency),
              }))}
            />
          </ul>
          <PairKeys label="The two bars" own="Yours" other={theOther(row.withDividends)} />
        </section>
        {page.split ? (
          <div className="order-3"><HoldCard split={page.split} currency={currency} /></div>
        ) : (
          <div className="order-3"><ListCard label="Learn"><LessonRow /></ListCard></div>
        )}
      </div>
    </>
  );
}

function OnlyFunds({ page }: { page: PageOf<'funds'> }) {
  const { currency, line } = page;
  return (
    <>
      <section aria-label="Your index funds" className={PANEL}>
        <HeadlineFigure
          label="Your index funds"
          value={wholeMoneyNamed(page.worth, currency)}
          change={page.gain === null ? undefined : `${signedWhole(page.gain, currency)} on ${wholeMoneyNamed(page.cost, currency)} put in`}
          tone={page.gain === null || Math.round(page.gain) === 0 ? 'flat' : page.gain > 0 ? 'up' : 'down'}
        />
        {line ? (
          <Lines line={line} own={line.worth} other={line.putIn} names={['Worth', 'Money put in']} currency={currency} what="Your index funds" keys={[{ name: 'Worth', slot: 'own' }, { name: 'Money put in', slot: 'index' }]} />
        ) : null}
        <p className="mt-[8px] text-small text-ink-3">{nameList(page.names)}</p>
      </section>
      {/* A code that was not read, or is not known, may be a company: the page never says there are none. */}
      <Notice
        headline="Nothing to compare yet"
        lines={page.unsure
          ? ['No company Lyra could compare.', 'The reason for each name is under Not counted.']
          : ['You hold no companies.', 'If you ever do, they show here beside the same money in the fund.']}
      />
    </>
  );
}

/** Made-up figures, and said to be: what the page looks like with something on it. */
const EXAMPLE = { own: [0, 120, 90, 260, 210, 420, 510, 480, 640], other: [0, 60, 140, 190, 260, 330, 380, 470, 560] };

function Nothing() {
  return (
    <>
      <section className="terminal-panel rounded-panel">
        <EmptyState icon={Layers} line="How would a fund have done?" second="Add a company and when you bought it." action={<Action href="/portfolio#add-holding">Add a holding</Action>} />
      </section>
      <section aria-label="What it looks like" className={PANEL}>
        <div className="flex flex-wrap items-center justify-between gap-[8px]">
          <h2 className="text-body font-[650] text-ink">What it looks like</h2>
          <Tag kind="caution">Example, not yours</Tag>
        </div>
        <div className="mt-[12px]">
          <MoneyPairChart own={EXAMPLE.own} other={EXAMPLE.other} days={['Bought', 'Today']} currency="AUD" label="Example, not yours: made-up companies up A$640 beside the same money in the fund up A$560." />
        </div>
        <ChartKeys label="The two lines" keys={[{ name: YOURS, slot: 'own' }, { name: sameMoney(true), slot: 'index' }]} />
        <p className="mt-[8px] text-small text-ink-3">Lyra puts the same money in the fund on the same days.</p>
      </section>
      <ListCard label="Learn"><LessonRow /></ListCard>
    </>
  );
}

const FAILED: Record<PageOf<'failed'>['why'], { headline: string; lines: string[] }> = {
  prices: { headline: 'Nothing could be read just now', lines: ['Lyra could not get the prices, so there is no comparison.', 'What you hold is safe on Portfolio.'] },
  sales: { headline: 'Your saved sales could not be read', lines: ['The figures would be wrong without them, so there is no comparison.', 'What you hold is safe on Portfolio.'] },
  rates: { headline: 'The exchange rates could not be read', lines: ['Your shares are in two currencies, so there is no comparison without them.', 'What you hold is safe on Portfolio.'] },
};

function boughtWords({ names, day }: PageOf<'wait'>): string {
  return day ? `You bought ${nameList(names)} on ${dayOfWeekWords(day)}.` : `You bought ${nameList(names)} since the last close.`;
}

/** Everything under the page's name, from what was worked out. */
export function IndexOrStocksBody({ page, holdings, onAgain }: { page: IndexOrStocksPage | null; holdings: PortfolioHolding[]; onAgain: () => void }) {
  if (!page) {
    return (
      <section aria-busy="true" aria-label="Index fund or stocks" className={PANEL}>
        <p className="mb-[12px] text-small text-ink-3">Reading prices for your companies and the fund.</p>
        <ChartOutline />
      </section>
    );
  }
  if (page.kind === 'failed') {
    return (
      <>
        <Notice kind="trouble" headline={FAILED[page.why].headline} lines={FAILED[page.why].lines} />
        <Action quiet wide onClick={onAgain}>Try again</Action>
        <HowCard />
      </>
    );
  }
  if (page.kind === 'nothing') return <Nothing />;
  const source = (
    <SourceLine
      lines={sourceLines(page.kind === 'funds' ? [] : page.funds, holdings).map((text) => ({ text }))}
      href={howItWorks('watchlistPortfolio')}
    />
  );
  if (page.kind === 'compared') {
    return (
      <>
        <div data-index-or-stocks="compared" className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"><Compared page={page} /></div>
        {source}
      </>
    );
  }
  return (
    <>
      {page.kind === 'funds' ? <OnlyFunds page={page} /> : null}
      {page.kind === 'wait' ? <Notice headline="One more day of prices needed" lines={[boughtWords(page), 'Both figures start with the next close.']} /> : null}
      {page.kind === 'none' ? (
        page.companies
          ? <Notice headline="None of your companies could be compared" lines={['The reason for each is under Not counted.']} />
          : <Notice headline="No companies to compare" lines={['Lyra compares company shares it knows with the same money in the fund.']} />
      ) : null}
      <NotCountedCard rows={page.notCounted} />
      {page.kind === 'none' ? <ListCard label="Learn"><LessonRow /></ListCard> : null}
      <HowCard page={page} />
      {source}
    </>
  );
}

export function IndexOrStocksView({ data }: { data: DashboardData }) {
  const router = useRouter();
  const { page, holdings, again } = useIndexOrStocks(data);
  return (
    <div data-index-or-stocks-page={page?.kind ?? 'loading'} className="mx-auto max-w-[960px] space-y-3 pb-28 xl:pb-6">
      <PageHeader backHref="/portfolio" title="Index fund or stocks" />
      {/* An account that could not be read is the server's to read again; everything else is read here. */}
      <IndexOrStocksBody page={page} holdings={holdings} onAgain={data.unavailable ? () => router.refresh() : again} />
    </div>
  );
}
