'use client';

import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Calculator, CircleMinus, PieChart, Scale } from 'lucide-react';
import { Action, EmptyState, ListCard, Notice, PlainRow } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { SKELETON } from '@/components/phone/Figure';
import {
  AnswerCard, BoughtBack, CARD, Caveats, GroupName, LinesCard, NotCountedCard, RateForm, RulesCard, SoldCard, SumsCard, TypedCard, WorthCard, type Typed,
} from '@/components/portfolio/AfterTaxCards';
import { useAfterTaxBook } from '@/components/portfolio/use-after-tax-book';
import { CGT_CHANGE_DAY } from '@/lib/cgt';
import { afterTax, type AfterTax } from '@/lib/true-return/after-tax';
import {
  AVERAGE_LEFT_OUT, averageRows, averageThisYear, leavesOut, NEW_RULE_SOURCE, notCounted, SALES_LEFT_OUT, soldThisYear, sourceLines, TAX_RULE_LINE, withoutAverage,
} from '@/lib/true-return/after-tax-words';
import type { DashboardData } from '@/types/scanner';

const TITLE = 'What you would keep after tax';
type Page = 'sums' | 'you' | 'shares' | 'rules';

const Sources = ({ lines }: { lines: string[] }) => (lines.length ? (
  <div className="px-1 text-xs leading-relaxed text-ink-3">{lines.map((line) => <p key={line}>{line}</p>)}</div>
) : null);

/**
 * If I sold today, how much would I keep (portfolio-after-tax-v3.html). An estimate from the reader's own tax rate,
 * worked out here on the device: the rate, the losses and the answer live in this page's memory and go when it closes.
 * They are saved nowhere and sent nowhere, Ask included, and no button here may carry `data-count`. It never says to
 * sell or to hold.
 */
export function AfterTaxView({ data }: { data: DashboardData }) {
  const { read, today, again } = useAfterTaxBook(data);
  const [typed, setTyped] = useState<Typed | null>(null);
  const [changing, setChanging] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  // The button that was pressed has gone, so the keyboard goes to what took its place.
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView?.({ block: 'start' });
  }, [page, changing, typed]);
  const go = (change: () => void) => {
    moved.current = true;
    change();
  };

  // At a rate of zero it gives what is held, sold and left out, which no rate changes. Only the answer uses the rate.
  const sums = useMemo(() => {
    if (!read) return null;
    const { book, average } = withoutAverage(read.book);
    const at = (taxPct: number, earlierLosses: number): AfterTax | null => {
      const answer = afterTax({ book, taxPct, earlierLosses, rates: read.rates, today: read.today });
      return 'reason' in answer ? null : answer;
    };
    return { book, average, plain: at(0, 0), answer: typed ? at(typed.rate, typed.losses) : null };
  }, [read, typed]);

  const frame = (children: ReactNode, back?: () => void) => (
    <div data-after-tax={page ?? 'main'} className="mx-auto max-w-[1160px] space-y-3 pb-28 xl:pb-6">
      <div ref={top} tabIndex={-1} className="scroll-mt-24 outline-none">
        {back ? <PageHeader title={TITLE} onBack={back} /> : <PageHeader title={TITLE} backHref="/portfolio" />}
      </div>
      {children}
    </div>
  );

  if (today && today >= CGT_CHANGE_DAY) {
    return frame(
      <>
        <section className={CARD}><EmptyState icon={Scale} line="The tax rule changed on 1 July 2027" second="Lyra does not work out the new one yet." /></section>
        <Sources lines={[NEW_RULE_SOURCE]} />
      </>,
    );
  }
  if (!read || !sums?.plain) {
    return frame(
      <>
        {[4, 3].map((lines) => (
          <section key={lines} aria-busy="true" aria-label="Loading" className={`${CARD} grid gap-[12px] p-4`}>
            {Array.from({ length: lines }, (_, at) => <span key={at} data-skeleton className={`block h-[20px] ${at === 0 ? 'w-2/5' : at === 1 ? 'w-3/5' : 'w-full'} ${SKELETON}`} />)}
          </section>
        ))}
        <p role="status" className="px-1 text-xs text-ink-3">Reading today&apos;s prices.</p>
      </>,
    );
  }

  const { holdings, rates, salesUnread, bookUnread, pricesUnread } = read;
  const { book, average, plain, answer } = sums;
  const averaged = averageThisYear(average, read.today);
  const missing = [...(salesUnread ? [SALES_LEFT_OUT] : []), ...(averaged.length ? [AVERAGE_LEFT_OUT] : [])];
  const sources = [...sourceLines({ book, holdings, rates, today: read.today }), TAX_RULE_LINE];
  const back = () => go(() => setPage(null));

  if (page && answer && typed) {
    const { you, shares } = leavesOut(book, average);
    const other = (name: string, to: Page) => <ListCard><PlainRow name={name} icon={to === 'you' ? CircleMinus : PieChart} chevron onClick={() => go(() => setPage(to))} /></ListCard>;
    if (page === 'sums') return frame(<><SumsCard answer={answer} typed={typed} missing={missing} /><Sources lines={sources} /></>, back);
    if (page === 'rules') return frame(<RulesCard />, back);
    return frame(
      <>
        <GroupName>What this leaves out</GroupName>
        {page === 'you' ? <LinesCard title="You and your income" lines={you} /> : other('You and your income', 'you')}
        {page === 'shares' ? <LinesCard title="The shares and the sums" lines={shares}><BoughtBack /></LinesCard> : other('The shares and the sums', 'shares')}
      </>,
      back,
    );
  }

  const ratesMissing = !rates && plain.leftOut.some(({ reason }) => reason === 'rate');
  const noneHeld = holdings.length === 0;
  const sold = plain.sold !== null;
  const unread = bookUnread ? 'Your shares could not be read' : pricesUnread ? "Today's prices could not be read" : !plain.held && ratesMissing ? 'The exchange rates could not be read' : null;

  if (!unread && noneHeld && !salesUnread && !soldThisYear(read.book, read.today)) {
    return frame(
      <section className={CARD}>
        <EmptyState icon={PieChart} line="No shares to work out yet" second="Add what you own and when you bought it." action={<Action href="/holdings">Add a holding</Action>} />
      </section>,
    );
  }

  const below = 'What you sold this tax year is below.';
  const notice = unread ? (
    <>
      <Notice kind="caution" headline={unread} lines={['So Lyra cannot say what you would keep.', ...(sold ? ['What you already sold is below.'] : [])]} />
      <Action wide quiet={sold && (!typed || changing)} onClick={again}>Try again</Action>
    </>
  ) : plain.held ? null : noneHeld && salesUnread ? (
    <>
      <Notice kind="caution" headline="Your saved sales could not be read" lines={['So Lyra cannot say what you sold this tax year.']} />
      <Action wide onClick={again}>Try again</Action>
    </>
  ) : noneHeld ? (
    <Notice headline="You hold no shares now" lines={[sold ? below : 'What you sold this tax year could not be counted.']} />
  ) : (
    <>
      <Notice headline="None of your shares could be counted" lines={[sold ? below : salesUnread ? 'Your saved sales could not be read either.' : 'So there is nothing to work out yet.']} />
      {salesUnread ? <Action wide onClick={again}>Try again</Action> : null}
    </>
  );

  const canWork = !unread && plain.held ? true : sold;
  const asking = canWork && (!answer || changing);
  const showing = canWork && answer && typed && !changing;
  const held = !unread && plain.held;
  // With the shares held not read, only the sales left out are named: the sales card still gives their tax.
  const left = [...notCounted(book, unread ? plain.leftOut.filter(({ soldOn }) => soldOn) : plain.leftOut), ...averageRows(averaged)];
  const notCountedCard = left.length > 0 ? <NotCountedCard rows={left} /> : null;
  // On a laptop the answer is beside the rest. With no answer to give, one column.
  const main = (
    <>
      {notice}
      {held && asking ? <WorthCard worth={held.worth} /> : null}
      {held && showing ? <AnswerCard answer={answer} missing={missing} /> : null}
      {held && showing ? notCountedCard : null}
    </>
  );
  const rest = (
    <>
      {asking ? <RateForm typed={typed} onWork={(next) => go(() => { setTyped(next); setChanging(false); })} /> : null}
      {held && showing ? <TypedCard typed={typed} onChange={() => go(() => setChanging(true))} /> : null}
      {sold && !(held && asking) ? <SoldCard answer={showing ? answer : plain} taxed={Boolean(showing)} missing={held ? [] : missing} /> : null}
      {!held && showing ? <TypedCard typed={typed} onChange={() => go(() => setChanging(true))} /> : null}
      {!held && showing ? <section className={`${CARD} p-4`}><Caveats estimate /></section> : null}
      {held && showing ? null : notCountedCard}
      {!canWork && !unread && !noneHeld ? <Action wide quiet href="/portfolio">Open Portfolio</Action> : null}
      {showing ? (
        <ListCard label="More about this estimate">
          <PlainRow name="How the tax is worked out" icon={Calculator} chevron onClick={() => go(() => setPage('sums'))} />
          <PlainRow name="What this leaves out" icon={CircleMinus} chevron onClick={() => go(() => setPage('you'))} />
          <PlainRow name="The rules" icon={BookOpen} chevron onClick={() => go(() => setPage('rules'))} />
        </ListCard>
      ) : null}
    </>
  );
  return frame(
    <>
      {held ? (
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-4">
          <div className="grid gap-3">{main}</div>
          <div className="grid gap-3">{rest}</div>
        </div>
      ) : <>{main}{rest}</>}
      {canWork ? <Sources lines={showing ? sources : sources.slice(0, -1)} /> : null}
    </>,
  );
}
