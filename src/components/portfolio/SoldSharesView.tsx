'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { Action, EmptyState, ListCard, Notice, TextAction } from '@/components/ScreenKit';
import { DoneLine, PageHeader, Sheet } from '@/components/ScreenKitForms';
import { SKELETON } from '@/components/phone/Figure';
import { localDayIso, writtenDay } from '@/lib/local-day';
import { putBackSaved, readSales, removeSaved, salesCount, type SalesRead } from '@/lib/saved-sales-client';
import { deviceTimezone } from '@/lib/timezone';
import { importsOf, type SavedImport, type SavedSale } from '@/lib/true-return/saved-sales';

/**
 * The sales a person's broker imports saved, and the one place to remove them (broker-sales-v3.html, part 2).
 * No button here may carry `data-count` (src/lib/counted-buttons.ts): what a person sold is never counted.
 */

const shares = (count: number) => count.toLocaleString('en-AU', { maximumFractionDigits: 6 });
const money = (amount: number, currency: string, most = 2) => `${currency} ${amount.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: most })}`;

/** "25 Dec 2026, 2:14pm", where the reader is. */
function savedWhen(at: string): string {
  const when = new Date(at);
  const time = when.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s/g, '').toLowerCase();
  return `${writtenDay(localDayIso(when, deviceTimezone()))}, ${time}`;
}

/** What was sold, at what price, and when. No figure is cut or broken over two lines. */
function SaleWords({ sale }: { sale: SavedSale }) {
  return (
    <span className="min-w-0 flex-1">
      <b className="block break-words text-body font-semibold text-ink">{sale.symbol}</b>
      <span className="block text-sub text-ink">
        <span className="whitespace-nowrap">{shares(sale.shares)} sold</span>
        {sale.price !== null && <> <span className="whitespace-nowrap">at {money(sale.price, sale.currency, 4)}</span></>}
      </span>
      <span className="block text-small text-ink-3">
        <span className="whitespace-nowrap">{writtenDay(sale.soldOn)}</span>
        {sale.brokerage !== null && <> · <span className="whitespace-nowrap">{money(sale.brokerage, sale.currency)} brokerage</span></>}
      </span>
    </span>
  );
}

const ROW = 'flex items-center justify-between gap-[12px] border-b border-line py-[10px] last:border-b-0';
/** The sheet names this many and counts the rest, so its buttons stay near. */
const NAMED = 5;

type Asking = { sales: SavedSale[]; from: SavedImport | null };
type Told =
  | { kind: 'removed'; words: string; removedAt: string | null }
  | { kind: 'back' }
  | { kind: 'not-back'; lines: string[] };

export function SoldSharesView() {
  const [read, setRead] = useState<SalesRead>({ state: 'loading' });
  const [asking, setAsking] = useState<Asking | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string[] | null>(null);
  const [told, setTold] = useState<Told | null>(null);
  const start = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setRead({ state: 'loading' });
    setRead(await readSales());
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  // The button that was pressed has gone with its sale, so the keyboard goes to what was said about it.
  useEffect(() => {
    if (told) start.current?.focus();
  }, [told]);

  const ask = (sales: SavedSale[], from: SavedImport | null) => {
    setRefused(null);
    setTold(null);
    setAsking({ sales, from });
  };

  const remove = async () => {
    if (!asking || busy) return;
    setBusy(true);
    setRefused(null);
    const answer = await removeSaved(asking.sales);
    // Read again whatever the answer: with none, only the list can say whether they went.
    const now = await readSales();
    setBusy(false);
    const gone = now.state === 'ready' && asking.sales.every(({ id }) => !now.sales.some((sale) => sale.id === id));
    if (answer?.ok || (!answer && gone)) {
      const [only] = asking.sales;
      setTold({ kind: 'removed', words: asking.from ? `Removed ${salesCount(asking.sales.length)}` : `Removed ${shares(only.shares)} ${only.symbol}`, removedAt: answer?.removedAt ?? null });
      setAsking(null);
      setRead(now);
      return;
    }
    if (now.state === 'ready') setRead(now);
    if (answer?.why === 'partly' || (!answer && now.state !== 'ready')) setRefused(['This may be only partly removed.', 'Close this and check the list.']);
    else if (answer?.why === 'gone') setRefused(['Your saved sales have changed since this list was read.', 'Nothing was removed.', 'Close this and check the list.']);
    else setRefused(['This could not be removed.', 'Nothing has changed.']);
  };

  const putBack = async (removedAt: string) => {
    if (busy) return;
    setBusy(true);
    const answer = await putBackSaved(removedAt);
    const now = await readSales();
    setBusy(false);
    setRead(now);
    setTold(answer?.ok ? { kind: 'back' }
      : { kind: 'not-back', lines: [answer?.why === 'newer' ? 'You have imported sales of the same share since.' : 'Check the list below.', 'To get it back, import the file again.'] });
  };

  const sales = read.state === 'ready' ? read.sales : [];
  const imports = importsOf(sales);
  const them = asking && asking.sales.length > 1 ? 'them' : 'it';

  return (
    <div data-sold-shares className="mx-auto max-w-[960px] space-y-3 pb-28 xl:pb-6">
      <PageHeader backHref="/portfolio" title="Shares you sold" sub={sales.length ? `${salesCount(sales.length)} saved` : undefined} />

      <div ref={start} tabIndex={-1} className="outline-none empty:hidden">
        {told?.kind === 'removed' && (
          <DoneLine undo={told.removedAt ? { onClick: () => void putBack(told.removedAt!), disabled: busy } : undefined}>{told.words}</DoneLine>
        )}
        {told?.kind === 'back' && <DoneLine quiet>Put back</DoneLine>}
        {told?.kind === 'not-back' && <Notice kind="trouble" headline="This could not be put back." lines={told.lines} />}
      </div>

      {read.state === 'loading' && (
        <section className="terminal-panel rounded-panel px-4" aria-busy="true" aria-label="Loading your sales">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="border-b border-line py-[14px] last:border-b-0">
              <span data-skeleton className={`block h-[14px] w-[70%] ${SKELETON}`} />
              <span data-skeleton className={`mt-[12px] block h-[14px] w-[45%] ${SKELETON}`} />
            </div>
          ))}
        </section>
      )}

      {read.state === 'failed' && (
        <>
          <Notice kind="trouble" headline="Your sales could not be loaded." lines={['Nothing has changed.']} />
          <Action quiet wide onClick={() => void load()}>Try again</Action>
        </>
      )}

      {(read.state === 'signed-out' || read.state === 'device') && (
        <section className="terminal-panel rounded-panel">
          {read.state === 'signed-out'
            ? <EmptyState line="Sign in to see your sales" action={<Action href="/auth/login">Sign in</Action>} />
            : <EmptyState icon={FileUp} line="Sales are saved only in an account" />}
        </section>
      )}

      {read.state === 'ready' && !sales.length && (
        <section className="terminal-panel rounded-panel">
          <EmptyState
            icon={FileUp}
            line="No sales saved yet"
            second="Import a broker file and tick the shares to save."
            action={<Action href="/portfolio#import">Import a broker file</Action>}
          />
        </section>
      )}

      {sales.length > 0 && (
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <ListCard title="Newest first">
            {sales.map((sale) => (
              <li key={sale.id} data-sale className={ROW}>
                <SaleWords sale={sale} />
                <TextAction label="Remove" ariaLabel={`Remove ${shares(sale.shares)} ${sale.symbol} sold ${writtenDay(sale.soldOn)}`} disabled={busy} onClick={() => ask([sale], null)} />
              </li>
            ))}
          </ListCard>
          <div className="grid gap-3">
            <ListCard title="By import">
              {imports.map((from) => (
                <li key={from.savedAt} data-import className={ROW}>
                  <span className="min-w-0 flex-1">
                    <b className="block text-body font-semibold text-ink">{savedWhen(from.savedAt)}</b>
                    <span className="block text-small text-ink-3">{[from.brokers, salesCount(from.sales.length)].filter(Boolean).join(' · ')}</span>
                  </span>
                  <TextAction label="Remove all" ariaLabel={`Remove all from ${savedWhen(from.savedAt)}`} disabled={busy} onClick={() => ask(from.sales, from)} />
                </li>
              ))}
            </ListCard>
            <p className="px-1 text-small text-ink-3">While you hold shares, your return on Portfolio counts these sales and names any it leaves out.</p>
          </div>
        </div>
      )}

      <Sheet
        open={asking !== null}
        title={asking && asking.sales.length > 1 ? `Remove these ${salesCount(asking.sales.length)}?` : 'Remove this sale?'}
        onClose={() => (busy ? undefined : setAsking(null))}
      >
        {asking && (
          <div className="grid gap-[12px]">
            {asking.from && <p className="text-sub text-ink-2">From the import on {savedWhen(asking.from.savedAt)}.</p>}
            <ul>
              {asking.sales.slice(0, NAMED).map((sale) => <li key={sale.id} className={ROW}><SaleWords sale={sale} /></li>)}
            </ul>
            {asking.sales.length > NAMED && <p className="text-sub text-ink-2">And {asking.sales.length - NAMED} more from this import.</p>}
            <p className="text-sub text-ink-2">Your return on Portfolio stops counting {them}.</p>
            <p className="text-sub text-ink-2">Your holdings do not change.</p>
            <p className="text-sub text-ink-2">To get {them} back later, import the file again.</p>
            <p className="text-small text-ink-3">Lyra keeps a record marked as removed until you delete your account.</p>
            {refused && <Notice kind="trouble" headline={refused[0]} lines={refused.slice(1)} />}
            <div className="grid gap-2">
              <Action wide onClick={() => void remove()} disabled={busy}>{asking.sales.length > 1 ? `Remove ${salesCount(asking.sales.length)}` : 'Remove sale'}</Action>
              <Action quiet wide onClick={() => setAsking(null)} disabled={busy}>Cancel</Action>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
