'use client';

import { derivePrimeSetups } from '@/lib/prime-setups';
import { bookOf, weightText, isPriced, noGainWords, splitsUnchecked } from '@/lib/portfolio-totals';
import { Activity, BellRing, BriefcaseBusiness, Radar, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DashboardData } from '@/types/scanner';
import { RotatingFaces } from '@/components/RotatingFaces';
import { PILOT_OPENING } from '@/lib/pilot';
import { useAlertPrefs } from '@/lib/alert-prefs';
import { alertsChoiceEntry } from '@/lib/alerts-control';
import { formatCurrency, formatNumber, formatSignedNumber, formatSignedPercent, scanTimeframe } from '@/lib/format';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useRelativeTime } from '@/lib/use-relative-time';
import { stateLabel } from '@/lib/portfolio-actions';
import { useDirectCalls } from '@/components/DirectCalls';
import { changeText, isKnown, NO_SCORE_YET, scorePhrase } from '@/lib/score-words';
import { currencyLabel } from '@/lib/money-named';

interface MetricStripProps {
  data: DashboardData;
  soloMode?: boolean;
}

interface Face {
  label: string;
  value: string;
  detail: string;
  tone: string;
  detailTone?: string;
}

const ORDER_KEY = 'lyra.metricStripOrder.v1';

// Hourly cadence; flag the scan tile amber/red once the last scan failed/skipped or is
// older than ~2x the cadence, so a dead cron never reads as a healthy scan. Local to
// MetricStrip on purpose - format.ts is owned by another process.
const STALE_AFTER_HOURS = 2;

function scanHoursAgo(finishedAt: string): number {
  const finished = new Date(finishedAt).getTime();
  if (!Number.isFinite(finished)) return Infinity;
  return (Date.now() - finished) / 3_600_000;
}

// A phone tile cuts off "Checking splits" and "Split unchecked", so the tiles say it shorter.
const tileWords = (words: string) => (words === 'Checking splits' ? 'Reading splits' : words);
const SPLITS_UNREAD = 'Splits unread';

// A third of a phone screen holds about 90px of text, so below `sm` nothing is cut off: words wrap and
// the small print steps down to 12px. The sizes are in rem so the 14px phone rule for paragraphs
// (globals.css) leaves them alone.
const FITS = '[overflow-wrap:anywhere] sm:truncate';

function FaceBlock({ face, icon: Icon }: { face: Face; icon: LucideIcon }) {
  // An amount like $138,810.00 is too wide for the box at the usual size.
  const valueSize = face.value.length > 9 ? 'text-[0.8rem] sm:text-sm' : 'text-sm';
  return (
    <div>
      <div className="flex items-center justify-between gap-1 sm:gap-2">
        <p className={`min-w-0 ${FITS} text-[0.8rem] font-semibold uppercase tracking-[0.03em] text-ink-3 sm:text-[9px] sm:tracking-[0.14em] md:text-[10px] md:tracking-[0.15em]`}>{face.label}</p>
        <Icon className={`${face.tone} shrink-0`} size={13} />
      </div>
      <p className={`numeric mt-1 ${FITS} font-mono ${valueSize} font-semibold md:text-base ${face.tone}`}>{face.value}</p>
      <p className={`numeric mt-0.5 ${FITS} text-[0.8rem] sm:text-[10px] ${face.detailTone ?? 'text-ink-3'}`}>{face.detail}</p>
    </div>
  );
}

/**
 * Command metric strip - six rotating tiles, each a "3-sided box" rolling through related
 * reads. Labels are short, and on a phone anything too long wraps. Long-press a tile
 * to lift it, then drag to reorder; the order persists per device. Failure mode is benign:
 * if a long-press never activates, the tiles just render and rotate as normal.
 */
export function MetricStrip({ data, soloMode = false }: MetricStripProps) {
  const ago = useRelativeTime();
  const direct = useDirectCalls();
  const { choice, tempMuted, statusLabel } = useAlertPrefs();
  const [signedOut, setSignedOut] = useState(false);
  useEffect(() => {
    const client = soloMode || !isSupabaseConfigured() ? null : createSupabaseBrowserClient();
    if (!client) return;
    let live = true;
    void client.auth.getSession().then(({ data: s }) => live && setSignedOut(!s.session)).catch(() => undefined);
    return () => { live = false; };
  }, [soloMode]);
  // The Alerts control's colour: On green, Quiet hours blue, Muted (or a snooze) red, Not set grey.
  const modeTone = tempMuted ? alertsChoiceEntry('muted').tone : choice ? alertsChoiceEntry(choice).tone : 'text-ink-2';

  const strong = data.signals.filter((s) => s.status === 'strong_setup').length;
  // One definition of "closing in" for the tile, the Near tile and the Prime Setups card: derivePrimeSetups.
  const closing = derivePrimeSetups(data.signals);
  const closingCount = closing.closingInTotal;
  const invalidations = data.signals.filter((s) => s.status === 'invalidated' || s.status === 'weakening').length;

  // Only a name with a score can be the best setup, and only a name with a change can be the worst:
  // a missing score is never a 0, and a first scan is never "+0".
  const bySignal = data.signals.flatMap((s) => (isKnown(s.score) ? [{ ...s, score: s.score }] : [])).sort((a, b) => b.score - a.score);
  const bestSetup = bySignal[0];
  const runnerUp = bySignal[1];
  const byDelta = data.signals.flatMap((s) => (isKnown(s.score) && isKnown(s.scoreDelta) ? [{ ...s, scoreDelta: s.scoreDelta }] : [])).sort((a, b) => a.scoreDelta - b.scoreDelta);
  const highestRisk = byDelta[0];
  const secondRisk = byDelta[1];

  // The strongest riser among ALL scanned names closing in (not only the reader's own watchlist), from the same function the card uses.
  const nearTrigger = closing.approaching[0]?.signal;

  const book = bookOf(data);
  const topHolding = [...book.holdings].sort((a, b) => b.marketValue - a.marketValue)[0];
  // An old share count can put the wrong holding on top.
  const unchecked = splitsUnchecked(book.holdings);
  // An unpriced holding has no gain to rank: left in, it was named the winner. Nor has one saved with
  // no cost, which Solo carries as 0%.
  const bestPerformer = data.portfolio.filter((h) => Number.isFinite(h.unrealisedPnlPercent) && h.averagePrice > 0 && !h.splitCheck).sort((a, b) => b.unrealisedPnlPercent - a.unrealisedPnlPercent)[0];

  const doubted = book.holdings.some((h) => h.splitCheck === 'failed');
  const pnlTone = doubted || !Number.isFinite(book.pnl) ? 'text-ink-3' : book.pnl >= 0 ? 'text-positive' : 'text-negative';
  // Why a holdings tile has no name: "No holdings" is only true of an empty book.
  const noName = (priced: boolean) => (data.portfolio.length === 0 ? 'No holdings' : priced ? (data.portfolio.some((h) => h.splitCheck === 'failed') ? SPLITS_UNREAD : tileWords(noGainWords(data.portfolio))) : 'Not priced');

  // Scan health: demo data is always treated as fresh; a live run is stale once it
  // failed/skipped or has aged past the freshness window. Drives the scan tile colour
  // and detail so a dead cron is visible at a glance rather than reading as healthy.
  const runStatus = data.latestRun.status;
  const runFailed = runStatus === 'failed' || runStatus === 'skipped';
  // The tiles read the last FINISHED run (src/lib/latest-run.ts); `scanning` says a newer one is under way,
  // and a run that is itself still `running` means none has finished yet, so it has no counts to show.
  const scanning = data.latestRun.scanning === true;
  const noFinishedRun = scanning && runStatus === 'running';
  const hoursAgo = scanHoursAgo(data.latestRun.finishedAt);
  const scanStale = data.generatedFrom !== 'demo' && (runFailed || hoursAgo > STALE_AFTER_HOURS);
  const scanTone = scanStale ? (runFailed ? 'text-negative' : 'text-accent') : 'text-ink-2';
  const scanDetail = runFailed
    ? `Scan ${runStatus} · ${formatNumber(data.latestRun.tickersScanned, 0)} names scored`
    : scanStale
      ? `Stale · expected about twice an hour`
      : `${formatNumber(data.latestRun.tickersScanned, 0)} names · ${scanTimeframe(data) === '1H' ? 'hourly' : scanTimeframe(data) === '1D' ? 'daily' : scanTimeframe(data)}`;

  // The sectors the scanned names really span, read from the scores on this screen.
  const categoryOf = new Map((data.tickers ?? []).map((ticker) => [ticker.symbol, ticker.category]));
  const sectors = new Set(data.signals.map((s) => categoryOf.get(s.symbol)).filter((c) => c && c !== 'unknown')).size;
  const coverage = data.unavailable ? 'data unavailable' : sectors ? `US · ${sectors} sector${sectors === 1 ? '' : 's'}` : 'US names';

  const tiles: { key: string; icon: LucideIcon; faces: Face[] }[] = [
    {
      key: 'signals',
      icon: TrendingUp,
      faces: [
        { label: 'Strong', value: strong.toString(), detail: `${closingCount} closing in / ${invalidations} risk`, tone: 'text-positive' },
        // "Top riser" only for a name whose score is really rising; a closing-in name that is not rising yet is said as that.
        nearTrigger
          ? isKnown(nearTrigger.scoreDelta) && nearTrigger.scoreDelta > 0
            ? { label: 'Top riser', value: nearTrigger.symbol, detail: scorePhrase(nearTrigger.score, nearTrigger.scoreDelta), tone: 'text-accent' }
            : { label: 'Closing in', value: nearTrigger.symbol, detail: isKnown(nearTrigger.score) ? `score ${nearTrigger.score}, not rising yet` : NO_SCORE_YET, tone: 'text-accent' }
          : { label: 'Top riser', value: '-', detail: 'None rising', tone: 'text-ink-3' },
        { label: 'Risk', value: invalidations.toString(), detail: highestRisk ? `${highestRisk.symbol} ${changeText(highestRisk.scoreDelta, highestRisk.score)}` : 'None', tone: invalidations > 0 ? 'text-negative' : 'text-positive' },
      ],
    },
    {
      key: 'portfolio',
      icon: BriefcaseBusiness,
      faces: [
        { label: book.note && currencyLabel(book.currency) ? `${book.currency} priced only` : 'Portfolio', value: formatCurrency(book.value, book.currency), detail: doubted ? SPLITS_UNREAD : Number.isFinite(book.pnl) ? `${formatCurrency(book.pnl, book.currency)} ${formatSignedPercent(book.pnlPct)}` : tileWords(book.noGain), tone: !doubted && Number.isFinite(book.pnl) ? pnlTone : 'text-ink-title', detailTone: pnlTone },
        // While any split is unchecked the ranking may be wrong, so no holding is named.
        unchecked
          ? { label: 'Largest', value: '-', detail: unchecked === 'pending' ? 'Reading splits' : SPLITS_UNREAD, tone: 'text-ink-3' }
          : topHolding
          ? { label: 'Largest', value: topHolding.symbol, detail: `${weightText(topHolding)} · ${formatCurrency(topHolding.marketValue, topHolding.currency)}`, tone: 'text-ink-title' }
          : { label: 'Largest', value: '-', detail: noName(false), tone: 'text-ink-3' },
        // A winner is a holding that is up: with every priced holding down there is none, and the tile
        // said "WINNER MSFT -4.7%" (board row 575).
        bestPerformer && bestPerformer.unrealisedPnlPercent > 0
          ? { label: 'Winner', value: bestPerformer.symbol, detail: `${formatSignedPercent(bestPerformer.unrealisedPnlPercent)} P/L`, tone: 'text-positive' }
          : { label: 'Winner', value: '-', detail: bestPerformer ? 'None up yet' : noName(data.portfolio.some(isPriced)), tone: 'text-ink-3' },
      ],
    },
    {
      key: 'best-setup',
      icon: Radar,
      faces: [
        bestSetup
          ? { label: 'Setup', value: `${bestSetup.symbol} ${bestSetup.score}`, detail: `${stateLabel(bestSetup.actionState, direct)} ${changeText(bestSetup.scoreDelta, bestSetup.score)}`, tone: 'text-accent' }
          : { label: 'Setup', value: 'N/A', detail: 'No signal', tone: 'text-ink-3' },
        bestSetup
          ? { label: 'Read', value: `RSI ${formatNumber(bestSetup.rsi, 0)}`, detail: `hist ${formatSignedNumber(bestSetup.macdHistogram, 2)}`, tone: 'text-blue-info' }
          : { label: 'Read', value: '-', detail: 'No signal', tone: 'text-ink-3' },
        runnerUp
          ? { label: 'Runner-up', value: `${runnerUp.symbol} ${runnerUp.score}`, detail: stateLabel(runnerUp.actionState, direct), tone: 'text-ink-2' }
          : { label: 'Runner-up', value: '-', detail: 'One name', tone: 'text-ink-3' },
      ],
    },
    {
      key: 'risk',
      icon: TrendingDown,
      faces: [
        highestRisk
          ? { label: 'Worst', value: highestRisk.symbol, detail: `${highestRisk.status.replaceAll('_', ' ')} ${changeText(highestRisk.scoreDelta, highestRisk.score)}`, tone: highestRisk.scoreDelta < 0 ? 'text-negative' : 'text-ink-3' }
          : { label: 'Worst', value: 'N/A', detail: 'No risk', tone: 'text-ink-3' },
        highestRisk
          ? { label: 'Read', value: `RSI ${formatNumber(highestRisk.rsi, 0)}`, detail: `hist Δ ${formatSignedNumber(highestRisk.histDelta, 2)}`, tone: 'text-negative-soft' }
          : { label: 'Read', value: '-', detail: 'No risk', tone: 'text-ink-3' },
        secondRisk
          ? { label: 'Watch', value: secondRisk.symbol, detail: `${secondRisk.status.replaceAll('_', ' ')} ${changeText(secondRisk.scoreDelta, secondRisk.score)}`, tone: 'text-ink-2' }
          : { label: 'Watch', value: '-', detail: 'Nothing', tone: 'text-ink-3' },
      ],
    },
    {
      key: 'scan',
      icon: Activity,
      faces: soloMode || data.mode === 'solo'
        ? [
            {
              label: 'Prices read',
              value: data.latestRun.finishedAt ? ago(data.latestRun.finishedAt) : 'Not read',
              detail: `${formatNumber(data.latestRun.tickersScanned, 0)} names · daily`,
              tone: 'text-ink-2',
            },
          ]
        : [
            // A scan under way has no finish time and no counts yet: say so, and show the last finished one beside it.
            scanning
              ? { label: 'Scan', value: 'Running', detail: noFinishedRun ? 'First scan under way' : `Last finished ${ago(data.latestRun.finishedAt)}`, tone: 'text-blue-info' }
              : { label: scanStale ? (runFailed ? 'Scan failed' : 'Scan stale') : 'Scan', value: ago(data.latestRun.finishedAt), detail: scanDetail, tone: scanTone, detailTone: scanStale ? scanTone : undefined },
            { label: 'Cadence', value: 'Every 30 min', detail: 'Hourly bars for alerts · daily bars for scores', tone: 'text-blue-info' },
            noFinishedRun
              ? { label: 'Coverage', value: '-', detail: 'Counting', tone: 'text-ink-3' }
              : { label: 'Coverage', value: formatNumber(data.latestRun.tickersScanned, 0), detail: coverage, tone: 'text-ink-title', detailTone: coverage.length > 14 ? 'text-ink-3 max-sm:tracking-tighter' : undefined },
          ],
    },
    {
      key: 'alerts',
      icon: BellRing,
      faces: soloMode
        ? [
            // One plain line, not three tiles of internal words (row 454, V4-134).
            { label: 'Solo', value: 'Saved on this device', detail: 'No alerts are sent from Solo', tone: 'text-ink-2' },
          ]
        : [
            {
              label: 'Alerts',
              value: formatNumber(data.latestRun.alertsSent, 0),
              // Row 564: those counts are the scan's, not a visitor's; someone with no account holds and watches nothing.
              detail: signedOut ? 'Sent in the last scan' : `${data.latestRun.portfolioOverlaysCreated} holdings, ${data.latestRun.watchlistOverlaysCreated} watched`,
              tone: 'text-blue-focus',
            },
            // A visitor with no account has no alert mode: say so, never the device default (Live).
            signedOut
              ? { label: 'Mode', value: 'No account', detail: 'Sign in for alerts', tone: 'text-ink-2' }
              : { label: 'Mode', value: statusLabel, detail: 'Tap avatar', tone: modeTone.split(' ').find((c) => c.startsWith('text-')) ?? 'text-ink-2' },
            { label: 'Delivery', value: 'Telegram', detail: 'Lyra\u2019s bot', tone: 'text-ink-2' },
          ],
    },
  ];

  const defaultKeys = tiles.map((t) => t.key);
  const tilesByKey = new Map(tiles.map((t) => [t.key, t]));

  const [order, setOrder] = useState<string[]>(defaultKeys);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const pressTimer = useRef<number | null>(null);
  const startPt = useRef<{ x: number; y: number } | null>(null);

  // Load saved order (merge: keep known saved keys, append any new tiles).
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(ORDER_KEY) || 'null');
      if (Array.isArray(saved)) {
        const known = new Set(defaultKeys);
        const merged = saved.filter((k: unknown): k is string => typeof k === 'string' && known.has(k));
        for (const k of defaultKeys) if (!merged.includes(k)) merged.push(k);
        setOrder(merged);
      }
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultKeys.join(',')]);

  // While dragging, track the pointer globally, reorder live, and block scroll.
  useEffect(() => {
    if (!dragKey) return;
    const onMove = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const overKey = el?.closest('[data-tile-key]')?.getAttribute('data-tile-key');
      if (!overKey || overKey === dragKey) return;
      setOrder((prev) => {
        const from = prev.indexOf(dragKey);
        const to = prev.indexOf(overKey);
        if (from < 0 || to < 0 || from === to) return prev;
        const next = [...prev];
        next.splice(from, 1);
        next.splice(to, 0, dragKey);
        return next;
      });
    };
    const onUp = () => {
      setDragKey(null);
      setOrder((prev) => {
        try {
          window.localStorage.setItem(ORDER_KEY, JSON.stringify(prev));
        } catch {
          /* ignore */
        }
        return prev;
      });
    };
    const blockScroll = (e: TouchEvent) => e.preventDefault();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    document.addEventListener('touchmove', blockScroll, { passive: false });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      document.removeEventListener('touchmove', blockScroll);
    };
  }, [dragKey]);

  const clearPress = () => {
    if (pressTimer.current) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };
  const startPress = (e: React.PointerEvent, key: string) => {
    startPt.current = { x: e.clientX, y: e.clientY };
    clearPress();
    pressTimer.current = window.setTimeout(() => setDragKey(key), 300);
  };
  // Cancel the long-press if the finger moves first (that is a scroll, not a hold).
  const maybeCancelPress = (e: React.PointerEvent) => {
    if (dragKey || !pressTimer.current || !startPt.current) return;
    if (Math.abs(e.clientX - startPt.current.x) > 8 || Math.abs(e.clientY - startPt.current.y) > 8) clearPress();
  };

  const ordered = order.map((k) => tilesByKey.get(k)).filter((t): t is (typeof tiles)[number] => Boolean(t));

  return (
    <section className="grid grid-cols-3 gap-1.5 xl:grid-cols-6">
      {ordered.map((tile) => {
        const offsetIndex = defaultKeys.indexOf(tile.key);
        const isDragging = dragKey === tile.key;
        return (
          <div
            key={tile.key}
            data-tile-key={tile.key}
            onPointerDown={(e) => startPress(e, tile.key)}
            onPointerMove={maybeCancelPress}
            onPointerUp={clearPress}
            onPointerCancel={clearPress}
            style={{ touchAction: dragKey ? 'none' : 'auto' }}
            className={`terminal-panel select-none rounded-panel p-2 transition ${
              isDragging ? 'z-10 scale-105 opacity-95 shadow-xl ring-1 ring-accent/60' : dragKey ? 'opacity-60' : ''
            }`}
          >
            <RotatingFaces
              fitTallest
              faces={tile.faces.map((face, fi) => (
                <FaceBlock key={fi} face={face} icon={tile.icon} />
              ))}
              intervalMs={5000}
              offsetMs={offsetIndex * 120}
            />
          </div>
        );
      })}
      <p className="col-span-full text-[11px] text-ink-3">{PILOT_OPENING}</p>
    </section>
  );
}
