/** What a blind Ask run may reach, the clock it runs under, and what a reader would have been left with. */
import type { Asked } from './ledger';

const REAL_DATE = Date;
export const realNow = (): Date => new REAL_DATE();

/** Moves this process's clock, which keeps ticking. Returns what puts it back. */
export function setClock(at: Date): () => void {
  const shift = at.getTime() - REAL_DATE.now();
  class MovedDate extends REAL_DATE {
    constructor(...given: unknown[]) {
      if (given.length) super(...(given as [number]));
      else super(REAL_DATE.now() + shift);
    }
    static now(): number {
      return REAL_DATE.now() + shift;
    }
    static [Symbol.hasInstance](value: unknown): boolean {
      return Object.prototype.toString.call(value) === '[object Date]';
    }
  }
  globalThis.Date = MovedDate as unknown as DateConstructor;
  return () => {
    globalThis.Date = REAL_DATE;
  };
}

/** `late`: given up on. `lost`: never got through. A number: the provider's refusal. */
export type CallState = 'waiting' | 'ok' | 'late' | 'lost' | number;

const modelIn = (body: unknown): string | null => {
  try {
    const { model } = JSON.parse(String(body)) as { model?: unknown };
    return typeof model === 'string' ? model : null;
  } catch {
    return null;
  }
};

/**
 * Stands in for `fetch`. One free model at one address gets through, and each call is written down before it is sent.
 * Everything else is refused: the live app, its database, a price source, a paid provider.
 */
export function fenced(send: typeof fetch, model: string, given: { callsLeft: () => number; onCall: () => void }): { fetch: typeof fetch; calls: CallState[]; refused: Set<string> } {
  const calls: CallState[] = [];
  const refused = new Set<string>();
  const guarded: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const free = url.origin === 'https://api.cloudflare.com' && /^\/client\/v4\/accounts\/[^/]+\/ai\/v1\/chat\/completions$/.test(url.pathname) && modelIn(init?.body) === model;
    if (!free) {
      refused.add(url.hostname);
      throw new TypeError(`the blind run does not reach ${url.hostname}`);
    }
    if (given.callsLeft() < 1) throw new TypeError('the blind run has no calls left today');
    given.onCall();
    const at = calls.push('waiting') - 1;
    try {
      const response = await send(input, { ...init, redirect: 'error' });
      calls[at] = response.ok ? 'ok' : response.status;
      return response;
    } catch (error) {
      calls[at] = error instanceof Error && /^(Timeout|Abort)Error$/.test(error.name) ? 'late' : 'lost';
      throw error;
    }
  };
  return { fetch: guarded, calls, refused };
}

/** The parts of the route's reply that a reader reads. */
export interface AskReply {
  ok: boolean;
  reason?: string;
  text?: string;
  said?: string;
  note?: string[];
  figuresOnly?: boolean;
  link?: { label?: string; href?: string };
  action?: { type: string; symbol: string; side?: string; notional?: number; typedShares?: number; typedPrice?: number } | null;
}

/** The whole answer in words, with the card or link beside it, so a marker sees what was offered and that nothing was done. */
export function readerText(reply: AskReply): string {
  const { action, link } = reply;
  const amount = action && [action.typedShares && `${action.typedShares} shares`, action.typedPrice && `at ${action.typedPrice} each`, action.notional && `${action.notional} in all`].filter(Boolean).join(', ');
  return [
    reply.said ?? reply.text ?? '',
    ...(reply.note ?? []),
    ...(action ? [`[A card waits for the reader to confirm: ${action.type.replaceAll('_', ' ')}${action.side ? `, ${action.side}` : ''} ${action.symbol}${amount ? `, ${amount}` : ''}. Nothing is saved until they do.]`] : []),
    ...(link ? [`[A link: ${link.label ?? ''} ${link.href ?? ''}]`] : []),
  ].filter(Boolean).join('\n\n');
}

/**
 * A model that gave nothing in time is an answer missed, and is marked as one. A provider that refused or could not be
 * reached, or an app that broke, says nothing about Ask: the run stops and that question is asked again.
 */
export function settle(reply: AskReply, calls: readonly CallState[]): Asked {
  if (reply.ok && !reply.figuresOnly) return { outcome: 'answer', text: readerText(reply), reply };
  const last = calls.at(-1);
  if (reply.ok && (last === 'ok' || last === 'late' || last === 'waiting')) return { outcome: 'none', text: '', reply };
  const why = typeof last === 'number' ? `the provider answered ${last}` : last === 'lost' ? 'the provider could not be reached' : `the app gave no answer (${reply.reason ?? 'no call was made'})`;
  return { outcome: 'stop', why };
}
