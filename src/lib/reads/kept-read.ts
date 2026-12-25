/**
 * One way to read public market data that now and then does not answer. It asks, and if there is no answer it quietly
 * asks once more. Askers at the same moment share one read. When neither try is answered it gives the last good answer,
 * marked old, for the screen to show with its day; with none it says the read failed.
 *
 * A read says it was NOT ANSWERED by throwing. Whatever it returns is an answer, an empty list included.
 * Answers are kept in this server's memory only, so a server that has just started has none. A failure is never kept:
 * the next ask, which is what Try again makes, really asks. Never for a reader's own rows: the memory is shared.
 */
export type KeptAnswer<T> = { status: 'new' | 'old'; value: T } | { status: 'failed' };

const SECOND_TRY_MS = 250;
/** Past this the last good answer is too old to show, whatever its day. */
const LAST_GOOD_MS = 24 * 60 * 60_000;
/** Different questions kept at once. The one answered longest ago goes first. */
const MOST_KEPT = 100;

export function keptRead<T>({ freshMs, keep = () => true, pauseMs = SECOND_TRY_MS }: {
  /** A good answer is given again without asking for this long. */
  freshMs: number;
  /** False for an answer that is true now but not worth keeping, such as "nothing stored yet". It still clears the one kept before. */
  keep?: (value: T) => boolean;
  pauseMs?: number;
}) {
  const good = new Map<string, { at: number; value: T }>();
  const asking = new Map<string, Promise<KeptAnswer<T>>>();

  async function askTwice(key: string, read: () => Promise<T>, now: number): Promise<KeptAnswer<T>> {
    for (const pause of [0, pauseMs]) {
      if (pause) await new Promise((resolve) => setTimeout(resolve, pause));
      try {
        const value = await read();
        // An answer replaces the one before it, also when it is not itself kept: what it no longer holds must not come back.
        good.delete(key);
        if (keep(value)) {
          good.set(key, { at: now, value });
          if (good.size > MOST_KEPT) good.delete(good.keys().next().value!);
        }
        return { status: 'new', value };
      } catch {
        // Not answered: once more, then the last good answer.
      }
    }
    const last = good.get(key);
    return last && now >= last.at && now - last.at < LAST_GOOD_MS ? { status: 'old', value: last.value } : { status: 'failed' };
  }

  return {
    /** `read` sets its own time limit, for each try. `key` names the question when one reader asks several. */
    ask(read: () => Promise<T>, { now = Date.now(), key = '' }: { now?: number; key?: string } = {}): Promise<KeptAnswer<T>> {
      const last = good.get(key);
      if (last && now >= last.at && now - last.at < freshMs) return Promise.resolve({ status: 'new', value: last.value });
      const already = asking.get(key);
      if (already) return already;
      const asked = askTwice(key, read, now).finally(() => asking.delete(key));
      asking.set(key, asked);
      return asked;
    },
    forget(): void {
      good.clear();
      asking.clear();
    },
  };
}
