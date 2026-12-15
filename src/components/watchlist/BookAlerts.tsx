'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Send, Smartphone } from 'lucide-react';
import { Action, AlertBell, AlertsLine, GroupLabel, TextAction } from '@/components/ScreenKit';
import { Sheet, StaticChips, SwitchRow } from '@/components/ScreenKitForms';
import { accountSave } from '@/lib/account-save';
import { WATCHLIST_EDIT_EVENT } from '@/lib/local-watchlist';
import { DEFAULT_WATCHLIST_ALERT_PCTS } from '@/lib/onboarding';
import { STRONG_SCORE } from '@/lib/score-bands';
import { formatCurrency } from '@/lib/format';
import { currencyForSymbol } from '@/lib/symbols';
import type { NotificationPreferences } from '@/lib/notifications/types';

type Name = { movementAlertPcts?: number[]; id?: string; symbol: string; targetSignalScore?: number; notes?: string; companyName?: string; targetBuyZone?: number | null; levelUnchecked?: boolean };
type Book = { kind: 'portfolio' | 'watchlist'; names: Name[]; solo: boolean };
type Setting = Pick<NotificationPreferences, 'mutedSymbols' | 'watchlistMovementAlerts' | 'portfolioMovementAlerts'>;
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
  return prefs;
}

const BellContext = createContext<(symbol: string) => ReactNode>(() => undefined);

export function useBookBell() {
  return useContext(BellContext);
}

export function SoloAlertsLine() {
  return <AlertsLine line="Alerts need an account." action={{ label: 'Sign in', href: '/auth/login' }} />;
}

/** Share one account read between the headline, the bells and the sheet. Solo keeps its names on device. */
export function useBookAlerts({ kind, names, solo }: Book) {
  const unique = [...new Map(names.map((name) => [name.symbol, name])).values()];
  const account = !solo && unique.length > 0;
  const [prefs, setPrefs] = useState<NotificationPreferences | null>();
  const [readFailed, setReadFailed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [open, setOpen] = useState<{ symbol?: string } | null>(null);
  useEffect(() => {
    if (!account) return;
    const controller = new AbortController();
    readAlerts(controller.signal).then((next) => {
      if (!controller.signal.aborted) {
        setPrefs(next);
        setReadFailed(false);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setReadFailed(true);
    });
    return () => controller.abort();
  }, [account]);

  const noBell = () => undefined;
  if (solo || prefs === null) return { bell: noBell, line: <SoloAlertsLine /> };
  if (readFailed) return { bell: noBell, line: <AlertsLine line="Alerts unavailable." action={{ label: 'Settings', href: settings }} /> };
  if (!prefs || !account) return { bell: noBell, line: null };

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
      const patch = change(current);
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
      setPrefs({ ...current, ...patch });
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
  const paused = prefs.muteAll || prefs.alertMode === 'muted' || !prefs.instantAlerts;
  const connected = prefs.pushEnabled || prefs.telegramEnabled || prefs.whatsappEnabled || prefs.slackEnabled;
  const setup = paused ? 'Alerts paused' : !connected ? 'Connect alerts' : prefs.perStockPings === false ? 'Choose your alerts' : null;
  const selected = unique.find((name) => name.symbol === open?.symbol);
  const portfolio = kind === 'portfolio';
  const movement = portfolio ? 'portfolioMovementAlerts' : 'watchlistMovementAlerts';
  // Holdings use the scanner's default sizes. Watchlist names can have different saved steps.
  const chips = selected && prefs[movement] && !muted.has(selected.symbol)
    ? moveLabels(portfolio ? DEFAULT_WATCHLIST_ALERT_PCTS : selected.movementAlertPcts ?? [])
    : [];
  const level = selected?.targetBuyZone;
  const levelText = selected?.levelUnchecked ? 'Level not checked' : level && Number.isFinite(level)
    ? formatCurrency(level, currencyForSymbol(selected!.symbol)) : 'No level set';
  const clearMutes = () => setEnabled(unique.map(({ symbol }) => symbol), true);
  const close = () => setOpen(null);
  const levelAction = selected?.id ? {
    label: level ? 'Edit' : 'Set level',
    onClick: () => {
      close();
      window.dispatchEvent(new CustomEvent(WATCHLIST_EDIT_EVENT, { detail: { ...selected, targetBuyPrice: selected.targetBuyZone } }));
      document.getElementById('watch-rule')?.scrollIntoView?.({ block: 'nearest' });
    },
  } : { label: 'Watchlist', href: '/watchlist#watch-rule' };
  const saveError = error ? <p role="alert" className="text-sm text-negative-soft">{error}</p> : null;
  const line = (
    <>
      <AlertsLine
        line={setup ?? `Alerts on for ${count} of ${unique.length}`}
        onOpen={() => setOpen({})}
        action={setup ? { label: 'Settings', href: settings } : count < unique.length ? { label: 'Alert me on all', onClick: clearMutes, disabled: busy } : undefined}
      />
      {!open && saveError}
    </>
  );
  const bell = (symbol: string) => (
    <AlertBell on={!setup && !muted.has(symbol)} label={`Alerts for ${symbol}`} onClick={() => setOpen({ symbol })} />
  );
  const sheet = (
    <Sheet open={!!open} title={selected ? `Alert me about ${selected.companyName || selected.symbol}` : portfolio ? 'Portfolio alerts' : 'Watchlist alerts'} onClose={close}>
      <div className="space-y-3">
        {setup && <p className="text-sm text-ink-2">{setup}. <TextAction label="Settings" href={settings} /></p>}
        {selected ? (
          <>
            <ul>
              <SwitchRow name={`Alerts for ${selected.symbol}`} checked={!muted.has(selected.symbol)} disabled={busy}
                onChange={(on) => setEnabled([selected.symbol], on)} />
              <SwitchRow name={portfolio ? 'Moves since you bought' : 'Moves since you added it'}
                second={portfolio ? 'All holdings' : 'All watchlist names'} checked={prefs[movement]}
                disabled={busy} onChange={(on) => void save(() => ({ [movement]: on }))} />
              {chips.length > 0 && (
                <li className="border-b border-line py-[12px]">
                  <StaticChips items={chips} label={`Move sizes for ${selected.symbol}, up or down unless a plus or minus sign specifies the direction`} />
                </li>
              )}
              <SwitchRow name="Crosses my price level" second={levelText} action={levelAction} />
              <SwitchRow name="Strong setup" second={`Score reaches ${STRONG_SCORE}`} action={{ label: 'Settings', href: settings }} />
            </ul>
            <GroupLabel>Send to</GroupLabel>
            <ul>
              <SwitchRow icon={Smartphone} name="This phone" action={{ label: 'Settings', href: settings }} />
              <SwitchRow icon={Send} name="Telegram" action={{ label: prefs.telegramEnabled ? 'Settings' : 'Connect', href: settings }} />
            </ul>
          </>
        ) : (
          <ul>
            {unique.map(({ symbol, companyName }) => (
              <SwitchRow key={symbol} name={symbol} second={companyName} checked={!muted.has(symbol)}
                disabled={busy} onChange={(on) => setEnabled([symbol], on)} />
            ))}
          </ul>
        )}
        {saveError}
        <Action block onClick={close}>Done</Action>
        <p className="text-center text-xs text-ink-3">Lyra reports the move without telling you what to do. <TextAction href={settings} label="How alerts work" /></p>
      </div>
    </Sheet>
  );
  return { bell, line, sheet };
}

/** Watchlist's count and list are siblings in the server-rendered page. */
export function WatchlistAlerts({ names, children }: { names: Name[]; children: ReactNode }) {
  const { bell, line, sheet } = useBookAlerts({ kind: 'watchlist', names, solo: false });
  return (
    <BellContext.Provider value={bell}>
      {names.length > 0 && line}
      {children}
      {sheet}
    </BellContext.Provider>
  );
}
