'use client';

import { ChannelLogo } from '@/components/notifications/ChannelLogo';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Smartphone } from 'lucide-react';
import { Action, AlertBell, AlertsLine, GroupLabel, TextAction } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { Sheet, StaticChips, SwitchRow } from '@/components/ScreenKitForms';
import { PhoneRow, TelegramConnect, usePhonePush, verifiedDestination, type NotificationApiState } from '@/components/notifications/DeliveryChannels';
import { TickerLogo } from '@/components/TickerLogo';
import { Toggle } from '@/components/Toggle';
import { AlertChart } from '@/components/watchlist/AlertChart';
import { accountSave } from '@/lib/account-save';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { WATCHLIST_EDIT_EVENT } from '@/lib/local-watchlist';
import { DEFAULT_WATCHLIST_ALERT_PCTS } from '@/lib/onboarding';
import { STRONG_SCORE } from '@/lib/score-bands';
import { LEVEL_HELD } from '@/lib/alert-status';
import { formatSharePrice } from '@/lib/format';
import { tradeCurrency } from '@/lib/symbols';
import { sortMoves } from '@/lib/notifications/moves-used';
import type { NotificationPreferences } from '@/lib/notifications/types';
import { WATCHLIST_ALERTS_SENT } from '@/lib/notifications/watchlist-sending';

type Name = { movementAlertPcts?: number[]; id?: string; symbol: string; targetSignalScore?: number; notes?: string; companyName?: string; targetBuyZone?: number | null; levelUnchecked?: boolean; /** What its moves are measured from: the price when it was added, or what was paid a share. */ startPrice?: number };
type Book = { kind: 'portfolio' | 'watchlist'; names: Name[]; solo: boolean };
type Setting = Pick<NotificationPreferences, 'mutedSymbols' | 'watchlistMovementAlerts' | 'portfolioMovementAlerts' | 'strongSetupAlerts' | 'levelAlerts'>;
const settings = '/account/notifications';
const endpoint = '/api/notifications';

// The account switch applies to every name. The chips describe the selected rule and
// never pretend to edit it. A one-way threshold must keep its direction.
function moveLabels(steps: number[]): string[] {
  const signed = new Set(steps);
  const sizes = [...new Set(steps.map(Math.abs))].sort((a, b) => a - b);
  return sizes.map((size) => {
    if (signed.has(-size) && signed.has(size)) return `${size}%`;
    return `${signed.has(size) ? '+' : '-'}${size}%`;
  });
}

async function readAlerts(signal?: AbortSignal) {
  const response = await accountSave(endpoint, { method: 'GET', cache: 'no-store', signal });
  const result = await response.json();
  if (response.status === 401 || result.demo) return null;
  const prefs: NotificationPreferences | undefined = result.preferences;
  if (!response.ok || !result.ok || !Array.isArray(prefs?.mutedSymbols) ||
      !prefs.mutedSymbols.every((value: unknown) => typeof value === 'string')) throw new Error();
  return { account: result as NotificationApiState, prefs };
}

const BellContext = createContext<(symbol: string) => ReactNode>(() => undefined);
const SheetOpenContext = createContext(false);
type LevelHeld = { line: string; settings: boolean } | null;
const LevelHeldContext = createContext<(symbol: string) => LevelHeld>(() => null);

export function useBookBell() {
  return useContext(BellContext);
}

/** Why a level set here on this name sends no alert, or null when it does. */
export function useLevelHeld(symbol: string): LevelHeld {
  return useContext(LevelHeldContext)(symbol.trim().toUpperCase());
}

/** True while the alert sheet is over the page, so the page's own gradient button can go quiet behind it. */
export function useAlertSheetOpen(): boolean {
  return useContext(SheetOpenContext);
}

/**
 * "Alerts need an account.": with Sign in for a guest on a site that has accounts, and the sentence
 * alone on Solo, where the sign-in page can only say there are none (Lyra-walk, 21 Dec).
 */
export function SoloAlertsLine() {
  return <AlertsLine line="Alerts need an account." action={isSupabaseConfigured() ? { label: 'Sign in', href: '/auth/login' } : undefined} />;
}

/** Share one account read between the headline, the bells and the sheet. Solo keeps its names on device. */
export function useBookAlerts({ kind, names, solo }: Book) {
  const unique = [...new Map(names.map((name) => [name.symbol, name])).values()];
  // An empty Watchlist reads the account too: the first level is typed there, and the form says when no alert follows.
  const account = !solo && (unique.length > 0 || (kind === 'watchlist' && isSupabaseConfigured()));
  const [delivery, setDelivery] = useState<NotificationApiState | null>();
  const prefs = delivery?.preferences;
  const [readFailed, setReadFailed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  // `offLast` is the names that were off when the list was opened: they keep the list's order fixed while it is open.
  const [open, setOpen] = useState<{ symbol?: string; offLast?: string[] } | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const phone = usePhonePush(delivery ?? {}, !!delivery?.push && !!open && account);
  useEffect(() => {
    if (!account) return;
    const controller = new AbortController();
    readAlerts(controller.signal).then((next) => {
      if (!controller.signal.aborted) {
        setDelivery(next?.account ?? null);
        setReadFailed(false);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setReadFailed(true);
    });
    return () => controller.abort();
  }, [account]);

  const noBell = () => undefined;
  if (solo || delivery === null) return { bell: noBell, line: <SoloAlertsLine />, sheetOpen: false, closeSheet: close };
  if (readFailed) return { bell: noBell, line: <AlertsLine line="Alerts unavailable." action={{ label: 'Settings', href: settings }} />, sheetOpen: false, closeSheet: close };
  if (!prefs || !delivery || !account) return { bell: noBell, line: null, sheetOpen: false, closeSheet: close };

  // A PATCH replaces the whole muted-symbol list. Merge the requested edit into a fresh account
  // read, including names outside this book. The route caps its list at 100 names.
  async function save(change: (current: NotificationPreferences) => Partial<Setting>) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const current = await readAlerts();
      if (!current) throw new Error();
      const patch = change(current.prefs);
      if (patch.mutedSymbols && patch.mutedSymbols.length > 100) {
        setError('Turn one name back on before muting more than 100.');
        return;
      }
      const response = await accountSave(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferences: patch }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok || result.demo) throw new Error();
      setDelivery({ ...current.account, preferences: { ...current.prefs, ...patch } });
    } catch {
      setError('Could not save your alerts.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function setEnabled(symbols: string[], enabled: boolean) {
    void save((current) => {
      const muted = new Set(current.mutedSymbols.map((name) => name.toUpperCase()));
      for (const symbol of symbols) {
        if (enabled) muted.delete(symbol);
        else muted.add(symbol);
      }
      return { mutedSymbols: [...muted] };
    });
  }
  const muted = new Set(prefs.mutedSymbols.map((symbol) => symbol.toUpperCase()));
  const count = unique.filter(({ symbol }) => !muted.has(symbol)).length;
  const muteOn = prefs.muteAll || prefs.alertMode === 'muted';
  // Briefs only stops every alert about a stock, levels too, whatever mode was chosen before it (should_send_alert_to_user).
  const briefsOnly = !muteOn && delivery.briefingsOnly === true;
  const paused = muteOn || !prefs.instantAlerts;
  // This mode drops every move of a name, held or watched (router.ts 4b). A level the reader set is still sent.
  const importantOnly = prefs.alertMode === 'quiet';
  const telegram = !!verifiedDestination(delivery, 'telegram');
  const connected = phone.accountEnabled || telegram ||
    !!verifiedDestination(delivery, 'whatsapp') || !!verifiedDestination(delivery, 'slack');
  const setup = briefsOnly ? 'Briefs only' : paused ? 'Alerts paused' : !connected ? 'Connect alerts' : prefs.perStockPings === false ? 'Choose your alerts' : null;
  // With no mode chosen, a level the reader set still sends its alert (router.ts isReaderLevel).
  const levelsOnly = setup === 'Choose your alerts' && prefs.levelAlerts !== false;
  /** What is true of every name in the sheet when `setup` holds alerts back. */
  const held = setup === 'Briefs only' ? 'You get briefs only, so no alert about a stock is sent.'
    : setup === 'Alerts paused' ? 'Alerts are paused, so none are sent.'
    : setup === 'Connect alerts' ? 'No place is connected, so none are sent.'
    : levelsOnly ? 'For now, only a price level you set sends an alert.'
    : 'You have not chosen your alerts, so none are sent.';
  // Settings has no way off briefs only, so that line offers no link.
  const everyLevel: LevelHeld = setup === 'Briefs only' ? { line: LEVEL_HELD.briefs, settings: false }
    : setup === 'Alerts paused' ? { line: LEVEL_HELD.paused, settings: true }
    : setup === 'Connect alerts' ? { line: LEVEL_HELD.nowhere, settings: true }
    : prefs.levelAlerts === false ? { line: LEVEL_HELD.off, settings: true } : null;
  // A name is turned back on at its own bell, so that line offers no link.
  const levelHeld = (symbol: string): LevelHeld => everyLevel ?? (muted.has(symbol) ? { line: LEVEL_HELD.name, settings: false } : null);
  const selected = unique.find((name) => name.symbol === open?.symbol);
  const portfolio = kind === 'portfolio';
  const movement = portfolio ? 'portfolioMovementAlerts' : 'watchlistMovementAlerts';
  // Holdings use the scanner's default sizes. Watchlist names can have different saved steps.
  const chips = selected && prefs[movement] && !muted.has(selected.symbol)
    ? moveLabels(portfolio ? DEFAULT_WATCHLIST_ALERT_PCTS : selected.movementAlertPcts ?? [])
    : [];
  const level = selected?.targetBuyZone;
  const levelText = selected?.levelUnchecked ? 'Level not checked' : level && Number.isFinite(level)
    ? formatSharePrice(level, tradeCurrency(selected!.symbol)) : 'No level set';
  const hasLevel = !!level && Number.isFinite(level) && !selected?.levelUnchecked;
  // Only what would really be sent is shaded: never an alert that is off, held back, or not sent yet.
  const nameOn = !!selected && !muted.has(selected.symbol);
  const movesSent = nameOn && !setup && !importantOnly && (portfolio || WATCHLIST_ALERTS_SENT) && prefs[movement] === true;
  // A holding's move comes up once and never again, and holds the smaller ones back for 30 days. While what has come
  // up is not known, no move is promised.
  const used = portfolio ? delivery.movesUsed && (delivery.movesUsed[selected?.symbol.toUpperCase() ?? ''] ?? []) : [];
  const sizesSent = movesSent ? (portfolio ? DEFAULT_WATCHLIST_ALERT_PCTS : selected.movementAlertPcts ?? []) : [];
  const moves = sortMoves(used ? sizesSent : [], used ?? []);
  const sizeWords = (sizes: number[]) => [...sizes].sort((a, b) => a - b).map((size) => `${size > 0 ? '+' : ''}${size}%`).join(', ');
  const sentLevel = nameOn && hasLevel && prefs.levelAlerts !== false && (!setup || levelsOnly) ? level : null;
  const levelOf = (name: Name) => !!name.targetBuyZone && Number.isFinite(name.targetBuyZone) && !name.levelUnchecked;
  function description(name: Name) {
    if (muted.has(name.symbol)) return 'Off';
    if (levelsOnly && !levelOf(name)) return 'No level set';
    const parts: string[] = [];
    const sizes = levelsOnly || importantOnly ? [] : moveLabels(portfolio ? DEFAULT_WATCHLIST_ALERT_PCTS : name.movementAlertPcts ?? []);
    if ((portfolio || WATCHLIST_ALERTS_SENT) && prefs?.[movement] && sizes.length) parts.push(`${sizes.join(', ')} moves`);
    // A whole-dollar level reads "$430 level", as the list is drawn; cents stay when the level has them.
    if (prefs?.levelAlerts && name.targetBuyZone && !name.levelUnchecked) parts.push(`${formatSharePrice(name.targetBuyZone, tradeCurrency(name.symbol)).replace(/\.00$/, '')} level`);
    if (prefs?.strongSetupAlerts && !levelsOnly) parts.push('strong setup');
    return parts.join(' · ') || name.symbol;
  }
  // The names that are off come last, as the list is drawn; each group keeps the book's own order. The order is
  // set when the list opens, never on a save: a name that moved as it was turned off would put the next name under
  // the finger, and a second tap would turn the wrong one off.
  const offLast = new Set(open?.offLast);
  const listed = [...unique.filter(({ symbol }) => !offLast.has(symbol)), ...unique.filter(({ symbol }) => offLast.has(symbol))];
  const clearMutes = () => setEnabled(unique.map(({ symbol }) => symbol), true);
  const levelAction = selected?.id ? {
    label: level ? 'Edit' : 'Set level',
    onClick: () => {
      close();
      window.dispatchEvent(new CustomEvent(WATCHLIST_EDIT_EVENT, { detail: { ...selected, targetBuyPrice: selected.targetBuyZone } }));
    },
  } : { label: 'Watchlist', href: '/watchlist#watch-rule' };
  const saveError = error ? <p role="alert" className="text-sm text-negative-soft">{error}</p> : null;
  const line = (
    <>
      <AlertsLine
        line={setup ?? (count === 0 && portfolio && prefs.portfolioMovementAlerts ? 'Hear when a holding moves 5%.' : `Alerts on for ${count} of ${unique.length}`)}
        onOpen={() => setOpen({ offLast: [...muted] })}
        action={setup ? { label: 'Settings', href: settings } : count < unique.length ? { label: count === 0 ? 'Turn on' : 'Alert me on all', onClick: clearMutes, disabled: busy } : undefined}
      />
      {!open && saveError}
    </>
  );
  const bell = (symbol: string) => (
    <AlertBell on={!setup && !muted.has(symbol)} label={`Alerts for ${symbol}`} onClick={() => setOpen({ symbol })} />
  );
  const sheet = (
    <Sheet open={!!open} title={selected ? `Alert me about ${selected.companyName || selected.symbol}` : 'Alerts'} onClose={close}>
      <div className="space-y-3">
        {setup && <p className="text-sm text-ink-2">{held} <TextAction label="Settings" href={settings} /></p>}
        {selected ? (
          <>
            {/* A name is turned off in the list, one tap back. A name that is off says so here, with the way back on. */}
            {muted.has(selected.symbol) && (
              <p className="text-sm text-ink-2">Alerts are off for {selected.symbol}. <TextAction label="Turn on" disabled={busy} onClick={() => setEnabled([selected.symbol], true)} /></p>
            )}
            <AlertChart key={selected.symbol} symbol={selected.symbol} startName={portfolio ? 'Bought' : 'Added'} startPrice={selected.startPrice} steps={moves.open} level={sentLevel}>
              {/* The moves switch is one setting for every name, so it lives in Notifications; here it is a label. */}
              <GroupLabel>{portfolio ? 'Moves since you bought' : 'Moves since you added it'}</GroupLabel>
              {chips.length > 0 ? (
                <StaticChips items={chips} label={`Move sizes for ${selected.symbol}, up or down unless a plus or minus sign specifies the direction`} />
              ) : !muted.has(selected.symbol) && (
                <p className="text-sm text-ink-2">Off. <TextAction label="Settings" href={settings} /></p>
              )}
              {!portfolio && !WATCHLIST_ALERTS_SENT && chips.length > 0 && <p className="text-sm text-ink-2">These are not sent yet.</p>}
              {importantOnly && chips.length > 0 && (portfolio || WATCHLIST_ALERTS_SENT) && <p className="text-sm text-ink-2">You chose only the important ones, so these are not sent.</p>}
              {movesSent && !used && <p className="text-sm text-ink-2">Which of these have already come up could not be read, so none is drawn.</p>}
              {moves.used.length > 0 && <p className="text-sm text-ink-2"><Sentences plain headline="Each size comes up once." lines={[`Already used: ${sizeWords(moves.used)}.`]} /></p>}
              {moves.heldBack.length > 0 && <p className="text-sm text-ink-2"><Sentences plain headline={`Held back for now: ${sizeWords(moves.heldBack)}.`} lines={['A bigger move the same way came up in the last 30 days.']} /></p>}
            </AlertChart>
            <ul>
              {/* A switch, as drawn. Nothing is kept for one name alone (a level has no armed or fired record), so
                  the switch is the account's level alerts, said as "all names"; it is off and still while this name
                  has no level. The level itself is changed from the link under it. */}
              <SwitchRow name="Crosses my price level" second={hasLevel ? `${levelText} \u00b7 all names` : levelText}
                checked={hasLevel && prefs.levelAlerts !== false} disabled={busy || !hasLevel} quiet={!!setup && !levelsOnly}
                onChange={(levelAlerts) => void save(() => ({ levelAlerts }))} />
              <li className="flex justify-end border-b border-line"><TextAction {...levelAction} /></li>
              {typeof prefs.strongSetupAlerts === 'boolean' ? (
                <SwitchRow name="Strong setup" second={`Score reaches ${STRONG_SCORE} · all names`}
                  checked={prefs.strongSetupAlerts} disabled={busy} quiet={!!setup} onChange={(strongSetupAlerts) => void save(() => ({ strongSetupAlerts }))} />
              ) : <SwitchRow name="Strong setup" second={`Score reaches ${STRONG_SCORE}`} action={{ label: 'Settings', href: settings }} />}
            </ul>
          </>
        ) : (
          <>
            {/* Never a count of names that are on while `setup` says why none of them is sent. */}
            {!setup && <AlertsLine line={`Alerts on for ${count} of ${unique.length}`}
              action={count < unique.length ? { label: 'Alert me on all', onClick: clearMutes, disabled: busy } : undefined} />}
            <ul>
              {listed.map((name) => (
                <li key={name.symbol} className="flex items-center gap-3 border-b border-line py-1.5 last:border-0">
                  <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
                    onClick={() => setOpen({ symbol: name.symbol })}>
                    <TickerLogo symbol={name.symbol} size={36} drawn />
                    <span className="min-w-0 break-words text-body font-medium text-ink">
                      {name.companyName || name.symbol}
                      <span className="block text-xs font-normal text-ink-3">{description(name)}</span>
                    </span>
                  </button>
                  <Toggle label={name.symbol} largeTarget checked={!muted.has(name.symbol)}
                    onClassName={!setup || (levelsOnly && levelOf(name)) ? 'bg-blue' : 'bg-ink-3'} offClassName="bg-line-strong"
                    disabled={busy} onChange={(on) => setEnabled([name.symbol], on)} />
                </li>
              ))}
            </ul>
          </>
        )}
        <GroupLabel>Send to</GroupLabel>
        <ul>
          {delivery.push ? <PhoneRow phone={phone} disabled={busy} />
            : <SwitchRow icon={Smartphone} name="This phone" action={{ label: 'Settings', href: settings }} />}
          {telegram || !delivery.telegramConnect ? (
            <SwitchRow mark={<ChannelLogo channel="telegram" />} name="Telegram" second={telegram ? 'On' : undefined}
              action={{ label: telegram ? 'Manage' : 'Connect', href: settings }} />
          ) : (
            <li className="flex items-center gap-3 py-2">
              <ChannelLogo channel="telegram" />
              <span className="min-w-0 flex-1 text-body font-medium text-ink">Telegram</span>
              <div className="min-w-0 max-w-[52%]">
                <TelegramConnect compact account={delivery} onPaired={setDelivery} disabled={busy} inSheet />
              </div>
            </li>
          )}
        </ul>
        {saveError}
        {/* The one-name sheet closes on Done. The list has no button of its own: it closes from its head. */}
        {selected && <Action block onClick={close}>Done</Action>}
        <p className="text-center text-xs text-ink-3">
          {selected ? <Sentences plain headline="Lyra reports the move." lines={['It never says what to do.']} /> : 'Tap a name to change what it alerts on.'}
          {' '}<TextAction href={settings} label="How alerts work" />
        </p>
      </div>
    </Sheet>
  );
  return { bell, line, sheet, levelHeld, sheetOpen: !!open, closeSheet: close };
}

const NOT_HELD = () => null;

/**
 * Watchlist's count and list are siblings in the server-rendered page. With `foot` the alerts line comes after
 * the children and the foot after it: the page opens on its names, then the line, then the add form.
 */
export function WatchlistAlerts({ names, children, foot }: { names: Name[]; children: ReactNode; foot?: ReactNode }) {
  const { bell, line, sheet, levelHeld, sheetOpen } = useBookAlerts({ kind: 'watchlist', names, solo: false });
  const held = (inside: ReactNode) => (
    <LevelHeldContext.Provider value={levelHeld ?? NOT_HELD}>
      <SheetOpenContext.Provider value={sheetOpen}>{inside}</SheetOpenContext.Provider>
    </LevelHeldContext.Provider>
  );
  return (
    <BellContext.Provider value={bell}>
      {foot === undefined && names.length > 0 && line}
      {held(children)}
      {foot !== undefined && names.length > 0 && line}
      {foot !== undefined && held(foot)}
      {sheet}
    </BellContext.Provider>
  );
}
