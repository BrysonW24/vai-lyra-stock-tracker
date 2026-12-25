'use client';

/**
 * One holding, opened, on a phone (portfolio-holding.html): "‹ Portfolio", the name and its bell, what
 * it is worth, its state, the figures behind it, then its plan, dividends and trades. It is a view of
 * /portfolio with no address of its own. On a wider screen a holding still opens in place under its row.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { holdInView } from '@/components/hold-in-view';
import { Clock, SlidersHorizontal } from 'lucide-react';
import { HandsOver } from '@/components/HandsOver';
import { HoldingDividends } from '@/components/portfolio/DividendsPanel';
import { HoldingTradesRow } from '@/components/portfolio/HoldingTrades';
import { Action, HeadlineFigure, IconTile, Notice, SampleTag, TextAction, type FigureLine } from '@/components/ScreenKit';
import { BackRow } from '@/components/ScreenKitForms';
import { SourceLink } from '@/components/SourceLink';
import { TickerLogo } from '@/components/TickerLogo';
import type { TradeLogRead } from '@/components/trades/useTradeLogs';
import type { PortfolioHolding } from '@/types/scanner';

const PHONE = '(max-width: 639px)';
const watchPhone = (changed: () => void) => {
  const query = window.matchMedia?.(PHONE);
  query?.addEventListener('change', changed);
  return () => query?.removeEventListener('change', changed);
};

/** A phone-width screen. The server, and a browser without matchMedia, read as a wide one. */
export function usePhone(): boolean {
  return useSyncExternalStore(watchPhone, () => Boolean(window.matchMedia?.(PHONE).matches), () => false);
}

const VIEW = 'holdingView';
const viewIn = (state: unknown): string | null => {
  const asked = (state as Record<string, unknown> | null)?.[VIEW];
  return typeof asked === 'string' ? asked : null;
};
/** Moves the page itself. A test DOM without scrolling skips it. */
const scrollPage = (top: number) => document.documentElement.scrollTo?.({ top, behavior: 'instant' });

const onScreen = (one: HTMLElement) => {
  const { top, bottom, height } = one.getBoundingClientRect();
  return height > 0 && bottom > 0 && top < window.innerHeight;
};

/** Everything on the page that opens this holding, in page order. */
const waysTo = (key: string) => [...document.querySelectorAll<HTMLElement>('[data-open-holding]')].filter((way) => way.dataset.openHolding === key);

/**
 * Which holding is open. It opens at the same address as a history entry, as Model lab's sub-pages do,
 * so Back (the row or the phone's own gesture) returns to the list instead of leaving /portfolio.
 */
export function useOpenedHolding(): { openedKey: string | null; openHolding: (key: string) => void; closeHolding: () => void } {
  const [openedKey, setOpenedKey] = useState<string | null>(null);
  const shown = useRef<string | null>(null);
  const listTop = useRef(0);
  /** The way into the opened holding that was used, and whether it was a small chart: the page can draw more ways while the holding is open. */
  const from = useRef<{ way: HTMLElement | null; tile: boolean; top: number | null }>({ way: null, tile: false, top: null });
  /** The way in that was just pressed, or null when the last press was on anything else. Safari gives a tapped button no focus. */
  const pressed = useRef<HTMLElement | null>(null);
  useEffect(() => {
    // A reload opens on the list, but the entry it reloaded may still name a holding: clear it (keeping
    // Next's own state), or Back from the next one would land on the old one.
    const state = window.history.state as Record<string, unknown> | null;
    if (viewIn(state)) {
      const { [VIEW]: _stale, ...rest } = state ?? {};
      window.history.replaceState(rest, '', window.location.href);
    }
    const onPop = (event: PopStateEvent) => setOpenedKey(viewIn(event.state));
    // A page restored from the back/forward cache shows what its entry names.
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setOpenedKey(viewIn(window.history.state));
    };
    // The bar's Portfolio tab leads to this same page, so nothing remounts: it means the list.
    // It goes to the page's old place and holds no row: Next.js may be taking the reader to the top.
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element && event.target.closest('a[href="/portfolio"]'))) return;
      from.current.top = null;
      setOpenedKey(null);
    };
    // While the press is on its way down, so before the button's own handler opens the holding.
    const onPress = (event: MouseEvent) => {
      pressed.current = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-open-holding]') : null;
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('pageshow', onShow);
    document.addEventListener('click', onClick);
    document.addEventListener('click', onPress, true);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pageshow', onShow);
      document.removeEventListener('click', onClick);
      document.removeEventListener('click', onPress, true);
    };
  }, []);
  // Back on the list: the same place in it, with the keyboard on the row that was opened.
  useEffect(() => {
    const before = shown.current;
    shown.current = openedKey;
    if (openedKey || !before) return;
    const ways = waysTo(before);
    // A small chart and a list row can open the same holding, and the charts can arrive while it is open. The one used
    // takes the keyboard back, or one of its kind if it was drawn again. With no word on which it was, it is the list's.
    const { way, tile, top } = from.current;
    const inTiles = (one: HTMLElement) => one.closest('[data-holding-tiles]') !== null;
    const back = ways.find((one) => one === way) ?? (way ? ways.filter((one) => inTiles(one) === tile).pop() : undefined) ?? ways.filter((one) => !inTiles(one)).pop() ?? ways[ways.length - 1];
    back?.focus({ preventScroll: true });
    // The cards above the list are drawn again and fill in, so the page's old place is no longer the row's: the row
    // goes back to its own height on the screen. With no row to go by, the page's place is the nearest there is.
    if (back && top !== null) return holdInView(back, top);
    scrollPage(listTop.current);
  }, [openedKey]);
  const openHolding = useCallback((key: string) => {
    listTop.current = document.documentElement.scrollTop;
    const way = pressed.current?.dataset.openHolding === key ? pressed.current : null;
    from.current = { way, tile: way?.closest('[data-holding-tiles]') != null, top: way && onScreen(way) ? way.getBoundingClientRect().top : null };
    const state = window.history.state as Record<string, unknown> | null;
    window.history.pushState({ ...(state ?? {}), [VIEW]: key }, '', window.location.href);
    setOpenedKey(key);
  }, []);
  const closeHolding = useCallback(() => {
    // Closed now, not when the browser has stepped back: a quick Undo after Remove would reopen the page.
    setOpenedKey(null);
    if (viewIn(window.history.state)) window.history.back();
  }, []);
  return { openedKey, openHolding, closeHolding };
}

/** The button over a list row that opens its holding as this page. The row shows no word for it. */
export function OpenHoldingButton({ symbol, holdingKey, onOpen }: { symbol: string; holdingKey: string; onOpen: (key: string) => void }) {
  return (
    <button
      type="button"
      data-open-holding={holdingKey}
      onClick={() => onOpen(holdingKey)}
      className="absolute inset-0 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-focus"
    >
      <span className="sr-only">{symbol} details</span>
    </button>
  );
}

const CARD = 'terminal-panel rounded-card px-[16px]';
const ROW = 'flex min-h-[52px] items-center gap-[12px] border-b border-line last:border-b-0';

export interface HoldingFigure {
  label: string;
  value: string;
  /** What the figure covers, in one muted line under its name. */
  second?: string | null;
}

export function HoldingPage({
  holding,
  company,
  group,
  bell,
  worth,
  notice,
  figures,
  plan,
  trades,
  tradesNote,
  account,
  quiet,
  canOpen,
  noOpen,
  onBack,
  onLog,
  logHref,
  onRemove,
  removing,
  sample = false,
}: {
  holding: PortfolioHolding;
  company?: string;
  group?: string;
  bell?: ReactNode;
  /** `sub` says in words why there is no figure. `reading` stands in while the price is read. */
  worth: { value: string; lines: FigureLine[]; sub?: string; reading?: ReactNode };
  /** The holding's state, or what a share split did to it: one amber notice. */
  notice: { headline: string; lines: string[]; split?: boolean; source?: { name: string; url: string } } | null;
  figures: HoldingFigure[];
  /** `onOpen` is left out while the plans are read, or when they could not be. */
  plan: { label: string; second?: string | null; due: boolean; onOpen?: () => void };
  trades: TradeLogRead;
  /** The capital gains tax date, inside Trades. */
  tradesNote?: string | null;
  account: boolean;
  /** Hands the one gradient to an open sheet's own button. */
  quiet: boolean;
  /** The ticker page has a score to open: the scan carries the name. Open is drawn only then. */
  canOpen: boolean;
  /** Said in Open's place. Left out for a retired name, whose worth already says it is no longer covered. */
  noOpen?: string | null;
  onBack: () => void;
  onLog?: () => void;
  /** An account's trades are logged on the trade log page: its address. The name is handed over, never in the address. */
  logHref?: string;
  /** Left out for a holding nobody can change: the sample on Look around. Then Edit and Remove are not drawn. */
  onRemove?: () => void;
  removing: boolean;
  /** Look around's sample: it says so, and leaves out the plan and the trades, which are the reader's own. */
  sample?: boolean;
}) {
  const { symbol } = holding;
  const heading = useRef<HTMLHeadingElement>(null);
  // A new view starts at its top, with a screen reader on its name.
  useEffect(() => {
    scrollPage(0);
    heading.current?.focus({ preventScroll: true });
  }, []);
  const under = [company ? symbol : null, group].filter(Boolean).join(' · ');
  const button = '!px-[8px]';
  return (
    <div className="grid min-w-0 gap-[12px]" data-holding-page={symbol}>
      <BackRow label="Portfolio" onBack={onBack} />
      <div className="flex min-w-0 items-center gap-[12px]">
        <TickerLogo symbol={symbol} companyName={company} size={36} drawn />
        <div className="min-w-0 flex-1">
          <h1 ref={heading} tabIndex={-1} className="break-words text-title font-bold text-ink outline-none">{company ?? symbol}</h1>
          {under ? <p className="truncate text-xs text-ink-3">{under}</p> : null}
        </div>
        {sample ? <SampleTag /> : null}
        {bell ? <span className="-my-[4px] -ml-[4px] -mr-[12px] flex">{bell}</span> : null}
      </div>

      {worth.reading ?? <HeadlineFigure label="Worth" value={worth.value} sub={worth.sub} lines={worth.lines} />}

      {notice ? (
        <div data-testid={notice.split ? 'split-note' : 'state-notice'}>
          <Notice kind="caution" headline={notice.headline} lines={notice.lines} />
          {notice.source ? <SourceLink name={notice.source.name} href={notice.source.url} /> : null}
        </div>
      ) : null}

      <ul className={CARD} aria-label={sample ? 'The sample holding' : 'What you hold'}>
        {figures.map(({ label, value, second }) => (
          <li key={label} className={ROW}>
            <span className="min-w-0 flex-1 text-body font-medium text-ink">
              {label}
              {second ? <span className="block text-xs font-normal text-ink-3" data-lot-words>{second}</span> : null}
            </span>
            <b className="shrink-0 text-right text-body font-bold tabular-nums text-ink">{value}</b>
          </li>
        ))}
      </ul>

      <ul className={CARD} aria-label={sample ? `Dividends for ${symbol}` : `Plan, dividends and trades for ${symbol}`}>
        {sample ? null : <li className={ROW}>
          <IconTile icon={SlidersHorizontal} />
          <span className="min-w-0 flex-1 py-[8px] text-body font-semibold text-ink">
            Your plan
            {plan.second ? <span className={`block text-xs font-normal ${plan.due ? 'text-accent' : 'text-ink-3'}`}>{plan.second}</span> : null}
          </span>
          {plan.onOpen ? <TextAction label={plan.label} ariaLabel={`${plan.label} for ${symbol}`} onClick={plan.onOpen} /> : null}
        </li>}
        <HoldingDividends holding={holding} account={account} sample={sample} />
        {sample ? null : <HoldingTradesRow symbol={symbol} read={trades} icon={Clock} note={tradesNote} />}
      </ul>

      {/* A button must lead somewhere: the ticker page only for a name the scan carries. */}
      {canOpen ? <Action wide quiet={quiet} href={`/tickers/${symbol}`}>Open {symbol}</Action>
        : noOpen ? <p className="text-sub text-ink-2">{noOpen}</p> : null}
      {/* Three across, as drawn. Under 360px "Log a trade" takes the width it needs. */}
      <div className={`grid gap-[8px] empty:hidden ${onLog || logHref ? 'grid-cols-3 max-[359px]:grid-cols-[auto_1fr_1fr]' : 'grid-cols-2'}`}>
        {onLog ? (
          <Action wide quiet className={button} onClick={onLog}>
            {/* The space sits outside the hidden words: one inside them is dropped from the spoken name. */}
            <span>Log a trade <span className="sr-only">in {symbol}</span></span>
          </Action>
        ) : logHref ? (
          <HandsOver to="trade" symbol={symbol}>
            <Action wide quiet className={button} href={logHref}>
              <span>Log a trade <span className="sr-only">in {symbol}</span></span>
            </Action>
          </HandsOver>
        ) : null}
        {onRemove ? (
          <>
            {/* The holdings page opens this holding's own form, not the list. */}
            <HandsOver to="edit-holding" symbol={symbol}>
              <Action wide quiet className={button} href="/holdings">
                <span>Edit <span className="sr-only">{symbol}</span></span>
              </Action>
            </HandsOver>
            <Action wide quiet className={`${button} !text-negative`} disabled={removing} onClick={onRemove}>
              <span>Remove <span className="sr-only">{symbol}</span></span>
            </Action>
          </>
        ) : null}
      </div>
    </div>
  );
}
