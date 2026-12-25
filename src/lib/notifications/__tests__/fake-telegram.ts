/**
 * A stand-in for Telegram's sendMessage that refuses what Telegram refuses: a tag left open or cut
 * short, more than 4,096 characters once the markup is read, and half of an emoji. Tests send here,
 * never to Telegram.
 */
import { visibleText } from '../telegram-templates';

export interface SentBody {
  chat_id: string;
  text: string;
  parse_mode?: string;
  reply_markup?: unknown;
}

function refusal({ text, parse_mode }: SentBody): string | null {
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(text)) return 'Bad Request: strings must be encoded in UTF-8';
  if (parse_mode === 'HTML') {
    if (/<[^>]*$/.test(text)) return `Bad Request: can't parse entities: Unclosed start tag at byte offset ${text.lastIndexOf('<')}`;
    const open: string[] = [];
    for (const [, closing, name] of text.matchAll(/<(\/?)([a-z]+)[^>]*>/g)) {
      if (!closing) open.push(name!);
      else if (open.pop() !== name) return `Bad Request: can't parse entities: Unmatched end tag "${name}"`;
    }
    if (open.length) return `Bad Request: can't parse entities: Can't find end tag corresponding to start tag "${open.at(-1)}"`;
  }
  const characters = (parse_mode === 'HTML' ? visibleText(text) : text).length;
  return characters > 4096 ? 'Bad Request: message is too long' : null;
}

/**
 * How Telegram answers one send. The two timeouts look the same to Lyra: the first message reached the
 * phone and its answer was lost, the second never arrived.
 */
export type Answer = 'yes' | 'busy' | 'blocked' | 'timed out, arrived' | 'timed out, lost';

const SAYS_NO: Partial<Record<Answer, [number, string]>> = {
  busy: [429, 'Too Many Requests: retry after 5'],
  blocked: [403, 'Forbidden: bot was blocked by the user'],
};

/**
 * `wait` is how long each answer takes, in order; the last one repeats. `answers` is what each send is
 * told, in order; every send after the last one is told yes.
 */
export function fakeTelegram(wait: number[] = [0], answers: Answer[] = []) {
  const bodies: SentBody[] = [];
  const delivered: SentBody[] = [];
  const fetch = async (_url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const body = JSON.parse(String(init?.body)) as SentBody;
    bodies.push(body);
    const ms = wait[Math.min(bodies.length, wait.length) - 1]!;
    if (ms > 0) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, ms);
        init?.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new DOMException('This operation was aborted', 'AbortError'));
        });
      });
    }
    const answer = answers[bodies.length - 1] ?? 'yes';
    const no = SAYS_NO[answer];
    if (no) return Response.json({ ok: false, error_code: no[0], description: no[1] }, { status: no[0] });
    // What fetch throws when the sender stops waiting.
    if (answer !== 'yes') {
      if (answer === 'timed out, arrived') delivered.push(body);
      throw new DOMException('This operation was aborted', 'AbortError');
    }
    const description = refusal(body);
    if (description) return Response.json({ ok: false, error_code: 400, description }, { status: 400 });
    delivered.push(body);
    return Response.json({ ok: true, result: { message_id: delivered.length } });
  };
  return { fetch, bodies, delivered };
}
