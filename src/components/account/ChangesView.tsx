'use client';

import { useCallback, useEffect, useState } from 'react';
import { changeFigures, changeTitle, undoneLine, undoParts, type MadeChange } from '@/lib/changes/made';
import { soloMadeChanges, undoSoloChange } from '@/lib/local-changes';
import { openLauncher } from '@/lib/launcher-events';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { Action, EmptyState, ListCard, Notice, TextAction } from '@/components/ScreenKit';
import { PageHeader, Sheet } from '@/components/ScreenKitForms';
import { SettingsLoading } from '@/components/account/SettingsLoading';
import { undoLines as tradeUndoLines } from '@/components/trades/TradeLogView';

/**
 * An account lists Ask's watchlist and portfolio adds only once migration 118 is applied; until then
 * it lists the Ask trades alone, and "Lyra has changed nothing" would be untrue for a reader who added
 * a name through Ask. So the empty page says only what this list can hold. Solo lists both.
 */
const EMPTY = {
  all: { line: 'Lyra has changed nothing.', listed: 'Changes you confirm in Ask are listed here.' },
  trades: { line: 'Lyra has logged no trades for you.', listed: 'Trades you confirm in Ask are listed here.' },
} as const;

type Loaded =
  | { status: 'ready'; signedIn: boolean; changes: MadeChange[]; addsListed: boolean }
  | { status: 'unavailable' }
  | null;

async function read(accounts: boolean): Promise<Loaded> {
  if (!accounts) return { status: 'ready', signedIn: true, changes: soloMadeChanges(), addsListed: true };
  try {
    const response = await fetch('/api/account/changes', { cache: 'no-store' });
    const body = (await response.json()) as { ok?: boolean; demo?: boolean; changes?: MadeChange[]; addsListed?: boolean };
    if (response.status === 401) return { status: 'ready', signedIn: false, changes: [], addsListed: false };
    if (body.demo) return { status: 'ready', signedIn: true, changes: soloMadeChanges(), addsListed: true };
    if (!response.ok || !body.ok || !body.changes) return { status: 'unavailable' };
    return { status: 'ready', signedIn: true, changes: body.changes, addsListed: body.addsListed === true };
  } catch {
    return { status: 'unavailable' };
  }
}

/** Undo through the same endpoints Ask's own Undo uses. Says what undo left alone, or why it refused. */
async function undoOnAccount(change: MadeChange): Promise<{ ok: boolean; error?: string; note?: string }> {
  const endpoint = change.kind === 'add_watchlist' ? '/api/watchlist' : change.kind === 'add_portfolio' ? '/api/portfolio' : '/api/trades';
  const body = change.kind === 'log_trade' ? { id: change.id } : { id: change.target, source: 'chat' };
  try {
    const response = await fetch(endpoint, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = (await response.json()) as { ok?: boolean; error?: string; data?: { note?: unknown } };
    if (!response.ok || !data.ok) return { ok: false, error: data.error || 'That change could not be undone, try again.' };
    return { ok: true, note: typeof data.data?.note === 'string' ? data.data.note : undefined };
  } catch {
    return { ok: false, error: 'That change could not be undone, try again.' };
  }
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

function dayLabel(at: string): string {
  const when = new Date(at);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(when, now)) return 'Today';
  if (sameDay(when, yesterday)) return 'Yesterday';
  return when.toLocaleDateString('en-AU', {
    weekday: 'short', day: 'numeric', month: 'short',
    ...(when.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

const timeOf = (at: string) => new Date(at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '');

/** "today at 9:14pm", "on Tue 8 Dec at 9:14pm": when the change was made, inside a sentence. */
function whenWords(at: string): string {
  const day = dayLabel(at);
  return `${day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : `on ${day}`} at ${timeOf(at)}`;
}

/** What goes back, in the sheet: an add's own line, or the trade log's words for a trade. */
function sheetLines(change: MadeChange): string[] {
  const parts = undoParts(change);
  if (parts) return parts;
  return tradeUndoLines({ id: change.id, symbol: change.symbol, side: change.sold ? 'sell' : 'buy', quantity_delta: (change.sold ? -1 : 1) * (change.shares ?? 0) });
}

function groupByDay(changes: MadeChange[]): Array<[string, MadeChange[]]> {
  const groups = new Map<string, MadeChange[]>();
  for (const change of changes) {
    const label = dayLabel(change.at);
    groups.set(label, [...(groups.get(label) ?? []), change]);
  }
  return [...groups];
}

function thisMonth(changes: MadeChange[]): number {
  const now = new Date();
  return changes.filter((change) => {
    const when = new Date(change.at);
    return when.getFullYear() === now.getFullYear() && when.getMonth() === now.getMonth();
  }).length;
}

function ChangeRow({ change, company, onUndo, busy }: { change: MadeChange; company?: string; onUndo: () => void; busy: boolean }) {
  const title = changeTitle(change);
  const second = [company, changeFigures(change) ?? timeOf(change.at)].filter(Boolean).join(' · ');
  return (
    <li data-change={change.id} className="flex min-h-[52px] items-center gap-3 border-b border-line py-2 last:border-b-0">
      <span className="min-w-0 flex-1">
        <span className="block break-words text-body font-semibold text-ink">{title}</span>
        <span className="mt-0.5 block break-words text-xs text-ink-3">{second}</span>
        {change.why && <span className="mt-0.5 block break-words text-xs text-ink-3">{change.why}</span>}
      </span>
      {change.state === 'done' && <TextAction label="Undo" ariaLabel={`Undo: ${title}`} onClick={onUndo} disabled={busy} />}
      {change.state === 'undone' && <span className="shrink-0 text-xs font-semibold text-ink-3">Undone</span>}
    </li>
  );
}

/**
 * Changes Lyra made: everything a reader confirmed on an Ask card, newest first, with Undo on each
 * one that can still be undone. Solo reads this browser; an account reads /api/account/changes.
 */
export function ChangesView({ names = {} }: { names?: Record<string, string> }) {
  const accounts = isSupabaseConfigured();
  const [loaded, setLoaded] = useState<Loaded>(null);
  const [asking, setAsking] = useState<MadeChange | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ done: boolean; lines: string[] } | null>(null);
  const load = useCallback(async () => setLoaded(await read(accounts)), [accounts]);

  useEffect(() => {
    void load();
  }, [load]);

  const undo = async () => {
    if (!asking || busy) return;
    setBusy(true);
    const change = asking;
    const outcome = accounts ? await undoOnAccount(change) : undoSoloChange(change);
    setBusy(false);
    setAsking(null);
    setResult(outcome.ok
      ? { done: true, lines: [undoneLine(change), ...(outcome.note ? [outcome.note] : [])] }
      : { done: false, lines: [outcome.error ?? 'That change could not be undone, try again.'] });
    await load();
  };

  const changes = loaded?.status === 'ready' ? loaded.changes : [];
  const count = thisMonth(changes);
  const empty = EMPTY[loaded?.status === 'ready' && loaded.addsListed ? 'all' : 'trades'];

  return (
    <div className="mx-auto max-w-xl space-y-3">
      <PageHeader backHref="/account" title="Changes Lyra made" sub={count > 0 ? `${count} this month` : undefined} />

      {loaded === null && <SettingsLoading rows={3} label="Loading the changes Lyra made" />}

      {loaded?.status === 'unavailable' && (
        <div className="space-y-2">
          <Notice kind="trouble" headline="Changes Lyra made: data unavailable" />
          <Action quiet onClick={() => void load()}>
            Try again
          </Action>
        </div>
      )}

      {result && <Notice kind={result.done ? 'info' : 'trouble'} headline={result.lines[0]!} lines={result.lines.slice(1)} />}

      {loaded?.status === 'ready' && !loaded.signedIn && (
        <section className="terminal-panel rounded-panel">
          <EmptyState
            line="Sign in to see the changes Lyra made."
            action={<Action quiet href="/auth/login">Sign in</Action>}
          />
        </section>
      )}

      {loaded?.status === 'ready' && loaded.signedIn && changes.length === 0 && (
        <section className="terminal-panel rounded-panel">
          <EmptyState
            line={empty.line}
            second="It only acts when you confirm."
            action={<Action quiet onClick={() => openLauncher('chat')}>Ask Lyra</Action>}
          />
          <p className="px-4 pb-4 text-center text-xs text-ink-3">{empty.listed}</p>
        </section>
      )}

      {changes.length > 0 && (
        <>
          {groupByDay(changes).map(([day, rows]) => (
            <ListCard title={day} key={day}>
              {rows.map((change) => (
                  <ChangeRow
                    key={`${change.kind}:${change.id}`}
                    change={change}
                    company={change.company ?? names[change.symbol]}
                    busy={busy}
                    onUndo={() => {
                      setResult(null);
                      setAsking(change);
                    }}
                  />
              ))}
            </ListCard>
          ))}
          <p className="px-1 text-xs text-ink-3">Every change was confirmed by you first.</p>
        </>
      )}

      <Sheet open={asking !== null} title="Undo this change?" onClose={() => (busy ? undefined : setAsking(null))}>
        {asking && (
          <div className="space-y-2 text-sub text-ink-2">
            <p>{`${changeTitle(asking)}, ${whenWords(asking.at)}.`}</p>
            {sheetLines(asking).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        )}
        <div className="mt-4 grid gap-2">
          <Action wide onClick={() => void undo()} disabled={busy}>
            Undo
          </Action>
          <Action quiet wide onClick={() => setAsking(null)} disabled={busy}>
            Keep it
          </Action>
        </div>
      </Sheet>
    </div>
  );
}
