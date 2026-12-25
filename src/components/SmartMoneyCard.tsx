'use client';

import { useBookSymbols } from '@/components/briefing/useDeviceSymbols';
import { Chips } from '@/components/ScreenKitForms';
import { Action, HeadlineFigure, HeadlineRow, ListCard, Notice, PlainRow } from '@/components/ScreenKit';
import type { BriefingBook } from '@/lib/updates/book';
import { DataMark } from '@/components/phone/DataLabel';

import { useMemo, useState } from 'react';
import { Newspaper } from 'lucide-react';
import { TickerLogo } from '@/components/TickerLogo';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';
import { DetailDrawer } from '@/components/DetailDrawer';
import { safeSourceUrl } from '@/components/SourceLink';
import { scoredAtWords } from '@/lib/score-words';
import { SMART_MONEY, eventDay, isExampleRow, type Backer, type SmartMoneyItem } from '@/lib/smart-money';

const BACKER_KIND: Record<Backer, string> = { government: 'Government', 'big-tech': 'Big tech', 'big-ai': 'Big AI' };

/**
 * Smart Money - small caps catching government / big-tech / big-AI money. News-driven, so
 * it sits outside the deterministic engine. Tap a row for the explainer drawer. Sample
 * shape until the live Finnhub-news -> AI-extraction pipeline lands (see lib/smart-money.ts).
 */
/** The visible mark on every example row: no invented catalyst sits unmarked beside a real company name. */
function ExampleChip() {
  return (
    <span data-example-mark className="inline-flex items-center gap-1 text-xs text-ink-2">
      <DataMark kind="example" /> made-up catalyst
    </span>
  );
}

/** Events shown before "Show older". */
const PAGE = 10;

/** Exact repeats (same ticker, backer and catalyst) count once, and the newest event by its feed date comes first. */
function tidy(items: SmartMoneyItem[]): SmartMoneyItem[] {
  const seen = new Set<string>();
  const once = items.filter((item) => {
    const key = `${item.ticker}|${item.backerName}|${item.catalyst}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return once.sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || 0);
}

/** Only the unchecked rows are drawn as examples; a checked row is not one. */
const EXAMPLE_ROWS = SMART_MONEY.filter(isExampleRow);

export function SmartMoneyCard({ items: given = EXAMPLE_ROWS, live = false, book, groups: industries = {}, scores = {}, scoredDays = {}, readClock }: {
  items?: SmartMoneyItem[];
  live?: boolean;
  book?: BriefingBook;
  /** The industry group of each name the scan list knows: "Semiconductors". */
  groups?: Record<string, string>;
  /** The score at the last scan, for the names Lyra scores. */
  scores?: Record<string, number>;
  /** The day each of those scores counts to (YYYY-MM-DD), where the scan kept one. */
  scoredDays?: Record<string, string>;
  /** When the headlines were read, in Sydney: "5:34pm". */
  readClock?: string;
}) {
  const items = useMemo(() => tidy(given), [given]);
  const about = (item: SmartMoneyItem) => [item.ticker, item.company, industries[item.ticker]].filter(Boolean).join(' · ');
  const [selected, setSelected] = useState<SmartMoneyItem | null>(null);
  // Only a real web address is linked, and only for an event read from the feed.
  const link = live ? safeSourceUrl(selected?.url) : null;
  const score = selected ? scores[selected.ticker] : undefined;

  const names = useBookSymbols(book);
  const [choice, setChoice] = useState('all');
  const [limit, setLimit] = useState(PAGE);
  const groups = (Object.keys(BACKER_KIND) as Backer[]).map((value) => ({
    value, label: BACKER_KIND[value],
    count: items.filter((item) => item.backer === value).length,
  })).filter((group) => group.count);
  const filters = [
    { value: 'all', label: 'All' },
    ...groups,
    ...(live && names.length ? [{ value: 'mine', label: 'Your names' }] : []),
  ];
  const active = filters.some((item) => item.value === choice) ? choice : 'all';
  const visible = items.filter((item) => active === 'all' || (active === 'mine' ? names.includes(item.ticker) : item.backer === active));

  return (
    <section className="space-y-3">
      <div className="terminal-panel rounded-panel p-[16px]">
        <HeadlineFigure label="Backing events" value={String(items.length)}
          tags={live ? <span className="text-xs text-ink-3">From the latest headlines</span> : <DataMark kind="sample" />}
          note={groups.map((g) => `${g.count} ${g.label.charAt(0).toLowerCase()}${g.label.slice(1)}`).join(' · ')} />
      </div>
      {filters.length > 2 && <Chips label="Backing" value={active} onChange={setChoice} options={filters} />}
      {!!items.length && !visible.length && <p role="status" className="py-3 text-sub text-ink-2">No backing events for your names in this read.</p>}
      {items.length === 0 && <Notice headline="Nothing found" lines={[`Lyra read the latest headlines${readClock ? ` at ${readClock} Sydney time` : ''} and found no small-cap backing events.`]} />}
      {visible.length > 0 && (
        <ul aria-label="Backing events" className="terminal-panel divide-y divide-line rounded-panel px-4">
          {visible.slice(0, limit).map((item) => (
            <li key={`${item.ticker}-${item.backerName}-${item.date}-${item.catalyst}`}>
              <button
                type="button"
                onClick={() => setSelected(item)}
                className="flex min-h-[60px] w-full items-center gap-[12px] py-[8px] text-left transition hover:bg-well"
              >
                <TickerLogo symbol={item.ticker} companyName={item.company} size={36} drawn />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <span className="block text-body font-semibold leading-[1.3] text-ink">{item.catalyst}</span>
                  <span className="block text-xs text-ink-3">{about(item)}</span>
                  {!live && <ExampleChip />}
                </span>
                {/* Who backs it, with the feed's day under it: a made-up event has no day to show. */}
                <span className="max-w-[35%] shrink-0 text-right text-sub text-ink [overflow-wrap:anywhere]">
                  {item.backerName}
                  {live ? <span className="block text-xs text-ink-3">{eventDay(item.date)}</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {visible.length > limit && (
        <Action quiet wide onClick={() => setLimit((n) => n + PAGE)}>
          Show older
        </Action>
      )}
      {visible.length > 0 && (
        <p className="text-xs text-ink-3">
          {live
            ? 'Open a row to check the Finnhub source behind each AI summary.'
            : 'These rows are examples, not live news: the company names are real but the catalysts and dates are made up to show the layout.'}
        </p>
      )}

      <DetailDrawer
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.catalyst ?? ''}
        subtitle={selected ? about(selected) : ''}
        badge={selected && !live ? <ExampleChip /> : undefined}
      >
        {selected && (
          <>
            <ListCard label="About this event">
              <PlainRow tall name="Backer" second={selected.backerName} value={BACKER_KIND[selected.backer]} />
              <PlainRow tall name="Surfaced" value={live ? eventDay(selected.date) : 'Example, no real date'} />
              {score !== undefined ? <PlainRow tall name="Score at last scan" value={String(Math.round(score))} second={selected ? scoredAtWords(scoredDays[selected.ticker]) : undefined} /> : null}
              {!live ? <PlainRow tall name="Source" value="Example" /> : null}
            </ListCard>
            {score !== undefined ? <ScoreLabel /> : null}
            {live ? (
              <ListCard title="Source headline" foot={['The title above is an AI summary of this headline.', 'It is news, not a price signal.']}>
                <HeadlineRow icon={Newspaper} group="research" title={selected.headline ?? selected.source} meta={`${selected.source} · ${eventDay(selected.date)}`} href={link ?? undefined} external />
              </ListCard>
            ) : null}
            {link ? <Action wide external href={link}>Open the headline</Action> : null}
            <Action quiet={Boolean(link)} wide href={`/tickers/${selected.ticker}`}>Open {selected.ticker}</Action>
            <p className="text-xs leading-4 text-ink-3">
              {live ? '' : 'Example row: the catalyst is made up and is not a real backing event. '}Research only, not financial advice.
            </p>
          </>
        )}
      </DetailDrawer>
    </section>
  );
}
