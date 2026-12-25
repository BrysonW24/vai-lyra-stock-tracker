'use client';

import { useCallback, useEffect, useState } from 'react';
import { Action, TextAction } from '@/components/ScreenKit';
import { memoryLine, readMemory, writeMemory, type Memory } from '@/lib/knows/memory';

const button = 'inline-flex min-h-11 items-center justify-center rounded-cell border px-3 text-sm font-semibold disabled:opacity-40';

/** Facts the reader told Lyra, each of which can be forgotten. */
export function MemoryPanel({ signedIn, solo, bare = false, onLoaded }: { signedIn: boolean; solo: boolean; /** Inside a sheet that already carries the title. */ bare?: boolean; onLoaded?: (memory: Memory) => void }) {
  const [memory, setMemory] = useState<Memory | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);

  const load = useCallback(async () => {
    const next = await readMemory();
    setMemory(next);
    onLoaded?.(next);
  }, [onLoaded]);

  useEffect(() => {
    if (signedIn) void load();
  }, [signedIn, load]);

  const write = async (change: Parameters<typeof writeMemory>[0]) => {
    setBusy(true);
    const ok = await writeMemory(change);
    setFailed(!ok);
    if (ok && 'fact' in change) setDraft('');
    await load();
    setAsking(false);
    setBusy(false);
  };

  return (
    <section className={bare ? 'space-y-2' : 'terminal-panel space-y-2 rounded-panel px-4 pb-3 pt-3'} aria-labelledby={bare ? undefined : 'knows-memory'} aria-label={bare ? 'Facts you told Lyra' : undefined}>
      {bare ? null : (
        <h2 id="knows-memory" className="text-body font-[650] text-ink">
          Facts you told Lyra
        </h2>
      )}

      {!signedIn ? (
        <p className="text-sm text-ink-2">{solo ? 'Memory needs an account. Solo keeps no facts about you.' : 'Sign in to see the facts you told Lyra.'}</p>
      ) : memory === null ? (
        <p className="text-sm text-ink-2">Loading...</p>
      ) : memory.status === 'off' ? (
        <p className="text-sm text-ink-2">Memory is not on yet, so Lyra is not keeping facts about you.</p>
      ) : memory.status === 'unavailable' ? (
        <p className="text-sm text-negative">Data unavailable.</p>
      ) : (
        <>
          {memory.facts.length === 0 ? (
            <p className="text-sm text-ink-2">Lyra remembers nothing yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {memory.facts.map((fact) => (
                <li key={fact.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="min-w-0">
                    <span className="block break-words text-sm text-ink-title">{fact.fact}</span>
                    <span className="block text-xs text-ink-3">{memoryLine(fact)}</span>
                  </span>
                  <TextAction label="Forget" ariaLabel={`Forget: ${fact.fact}`} disabled={busy} onClick={() => void write({ id: fact.id })} />
                </li>
              ))}
            </ul>
          )}

          <form
            className="flex gap-1.5"
            onSubmit={(event) => {
              event.preventDefault();
              if (draft.trim()) void write({ fact: draft.trim() });
            }}
          >
            <label htmlFor="memory-new" className="sr-only">
              A fact to remember
            </label>
            <input
              id="memory-new"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Something to remember"
              maxLength={280}
              className="min-h-11 min-w-0 flex-1 rounded-cell border border-line-strong bg-panel px-2.5 text-sm text-ink-title outline-none focus:border-accent"
            />
            <button
              type="submit"
              disabled={busy}
              aria-disabled={!draft.trim()}
              aria-describedby={!draft.trim() ? 'memory-add-why' : undefined}
              className={`${button} border-positive/40 bg-positive-tint text-positive aria-disabled:opacity-40`}
            >
              Add
            </button>
          </form>
          {!draft.trim() && (
            <p id="memory-add-why" className="text-xs text-ink-3">
              Type something for Lyra to remember, then add it.
            </p>
          )}

          {asking ? (
            <div className="space-y-2 rounded-cell border border-line-strong p-2.5">
              <p className="text-sm text-ink">This forgets every fact and your saved chat. It cannot be undone.</p>
              <div className="flex gap-1.5">
                <button type="button" disabled={busy} onClick={() => void write({ all: true })} className={`${button} border-negative text-negative`}>
                  Yes, forget all
                </button>
                <button type="button" disabled={busy} onClick={() => setAsking(false)} className={`${button} border-line text-ink-2`}>
                  Keep
                </button>
              </div>
            </div>
          ) : (
            <Action quiet wide onClick={() => setAsking(true)}>
              Forget everything
            </Action>
          )}

          {memory.facts.length > 0 ? <p className="text-xs text-ink-3">Lyra uses these when it answers you.</p> : null}

          {failed && (
            <p role="status" className="text-sm text-negative">
              That did not save. Try again.
            </p>
          )}
        </>
      )}
    </section>
  );
}
