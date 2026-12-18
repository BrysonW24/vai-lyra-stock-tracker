'use client';

import { useBookSymbols } from '@/components/briefing/useDeviceSymbols';
import { Chips } from '@/components/ScreenKitForms';
import { Action, HeadlineFigure, Notice } from '@/components/ScreenKit';
import type { BriefingBook } from '@/lib/updates/book';
import { DataMark } from '@/components/phone/DataLabel';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { TickerLogo } from '@/components/TickerLogo';
import { DetailDrawer } from '@/components/DetailDrawer';
import { useRelativeTime } from '@/lib/use-relative-time';
import { SMART_MONEY, type Backer, type SmartMoneyItem } from '@/lib/smart-money';

const BACKER_STYLE: Record<Backer, string> = {
  government: 'border-blue-info/40 bg-blue-tint text-pending',
  'big-tech': 'border-pending/40 bg-pending/10 text-pending',
  'big-ai': 'border-positive/40 bg-positive-tint text-positive',
};
const BACKER_KIND: Record<Backer, string> = { government: 'Gov', 'big-tech': 'Big tech', 'big-ai': 'Big AI' };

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

export function SmartMoneyCard({ items: given = SMART_MONEY, live = false, book }: { items?: SmartMoneyItem[]; live?: boolean; book?: BriefingBook }) {
  const items = useMemo(() => tidy(given), [given]);
  const ago = useRelativeTime();
  const [selected, setSelected] = useState<SmartMoneyItem | null>(null);

  const names = useBookSymbols(book);
  const [choice, setChoice] = useState('all');
  const [limit, setLimit] = useState(PAGE);
  const groups = (Object.keys(BACKER_KIND) as Backer[]).map((value) => ({
    value, label: value === 'government' ? 'Government' : BACKER_KIND[value],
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
      <HeadlineFigure label="Backing events" value={String(items.length)}
        tags={live ? <span className="text-xs text-ink-3">From the latest headlines</span> : <DataMark kind="sample" />}
        note={groups.map((g) => `${g.count} ${g.label}`).join(' · ')} />
      {filters.length > 2 && <Chips label="Backing" value={active} onChange={setChoice} options={filters} />}
      {!!items.length && !visible.length && <p role="status" className="py-3 text-sub text-ink-2">No backing events for your names in this read.</p>}
      {items.length === 0 && <Notice headline="Nothing found" lines={['Lyra read the latest headlines and found no small-cap backing events.']} />}
      {visible.length > 0 && (
        <div className="terminal-panel divide-y divide-line rounded-panel px-4">
          {visible.slice(0, limit).map((item) => (
            <button
              type="button"
              key={`${item.ticker}-${item.backerName}-${item.date}-${item.catalyst}`}
              onClick={() => setSelected(item)}
              className="flex min-h-11 w-full items-center gap-3 py-3 text-left hover:bg-well"
            >
              <TickerLogo symbol={item.ticker} companyName={item.company} size={32} />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="block text-body font-semibold leading-snug text-ink">{item.catalyst}</span>
                <span className="mt-1 block text-sub text-ink-2">{item.ticker} · {item.company}</span>
                <span className="block text-xs text-ink-3">{item.backerName}{live ? ` · ${ago(item.date)}` : ''}</span>
                {!live && <ExampleChip />}
              </span>
            </button>
          ))}
        </div>
      )}
      {visible.length > limit && (
        <Action quiet wide onClick={() => setLimit((n) => n + PAGE)}>
          Show older
        </Action>
      )}
      {visible.length > 0 && (
        <p className="border-t border-line px-3 py-1.5 font-mono text-xs text-ink-3">
          {live
            ? 'Open a row to check the Finnhub source behind each AI summary.'
            : 'These rows are examples, not live news: the company names are real but the catalysts and dates are made up to show the layout.'}
        </p>
      )}

      <DetailDrawer
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.ticker} · ${selected.company}` : ''}
        subtitle={selected ? `Backed by ${selected.backerName}` : ''}
        badge={
          selected ? (
            <span className={`mb-1 inline-block rounded border px-2 py-0.5 font-mono text-xs uppercase tracking-[0.12em] ${BACKER_STYLE[selected.backer]}`}>
              {BACKER_KIND[selected.backer]} money
            </span>
          ) : undefined
        }
      >
        {selected && (
          <>
            <p className="text-xs leading-snug text-ink-2">
              A small cap drawing attention because {selected.backerName} ({BACKER_KIND[selected.backer]}) money or programs are flowing toward it. News-driven, not a price signal - context for your own research.
            </p>
            <div className="rounded-cell border border-line-strong bg-panel p-3">
              <p className="text-sub font-semibold text-ink">Catalyst</p>
              <p className="mt-1 text-[12px] leading-snug text-ink-title">{selected.catalyst}</p>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-xs">
              <span className="text-ink-3">Backer</span>
              <span className="text-right text-ink-title">{selected.backerName}</span>
              <span className="text-ink-3">Type</span>
              <span className="text-right text-ink-title">{BACKER_KIND[selected.backer]}</span>
              <span className="text-ink-3">Surfaced</span>
              <span className="text-right text-ink-title">{live ? ago(selected.date) : 'Example, no real date'}</span>
              <span className="text-ink-3">Source</span>
              {!live ? (
                <span className="text-right text-ink-title">Example</span>
              ) : selected.url ? (
                <a href={selected.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 items-center justify-end justify-self-end text-right text-accent underline">{selected.source}</a>
              ) : (
                <span className="text-right text-ink-title">{selected.source}</span>
              )}
            </div>
            <Link
              href={`/tickers/${selected.ticker}`}
              className="inline-flex min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 items-center gap-1 rounded border border-line-strong bg-panel px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-ink-2 transition hover:text-ink"
            >
              Open {selected.ticker} <ArrowUpRight size={12} />
            </Link>
            <p className="text-xs leading-4 text-ink-3">
              {live ? '' : 'Example row: the catalyst is made up and is not a real backing event. '}Research only, not financial advice.
            </p>
          </>
        )}
      </DetailDrawer>
    </section>
  );
}
