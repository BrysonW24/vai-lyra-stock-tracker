import type { ReactNode } from 'react';
import { BrandLogo } from '@/components/BrandLogo';
import { DataLabel } from '@/components/phone/DataLabel';
import { kitLabelClass } from '@/components/ScreenKit';
import { PROD_ORIGIN } from '@/lib/community-contract';
import { buildTelegramTextForEvent } from '@/lib/notifications/telegram-templates';
import type { NotificationEvent } from '@/lib/notifications/types';

/**
 * Made-up names, each with a digit so none can be a listed US or ASX code, and made-up prices.
 * The page labels them as an example.
 */
export const PREVIEW_SYMBOLS = ['XORB1', 'XIMG1', 'XVOX1'] as const;
const [ORB, IMG, VOX] = PREVIEW_SYMBOLS;

const base = {
  userId: 'example',
  evidenceRefs: [],
  idempotencyKey: 'example',
  createdAt: '2026-12-17T07:00:00.000Z',
} satisfies Partial<NotificationEvent>;

/** Two kinds of message a connected account gets, built as the workers build them. */
export const PREVIEW_EVENTS: NotificationEvent[] = [
  {
    ...base,
    id: 'example-level',
    type: 'watchlist_price_move',
    title: `${ORB}: your level`,
    body: `${ORB} closed the hour at US$41.20, below the US$42.00 level you set on 3 December.`,
    triggerReason: `${ORB} closed the hour at US$41.20, below the US$42.00 level you set on 3 December.`,
    relatedEntityType: 'symbol',
    relatedEntityId: ORB,
    url: `${PROD_ORIGIN}/tickers/${ORB}`,
    relevanceScore: 100,
    dedupeKey: `reader_level:${ORB}:below:42.00:2026-12-16`,
    // The figures a worker stores with the event; the short message is drawn from these.
    payload: { target_price: 42, current_price: 41.2, candle_time: '2026-12-16T20:30:00+00:00', target_price_set_at: '2026-12-02T20:00:00Z', ticker_name: 'Example Orbital Co', ticker_what: 'satellites' },
  },
  {
    ...base,
    id: 'example-digest',
    type: 'daily_digest',
    title: '2 strong setups and 4 to watch today',
    body: [
      'Scanner today: 52 symbols scored, 2 strong setups, 4 watchlist setups, 1 alert sent.',
      `Top setups: ${ORB} 78/100 (+6), ${IMG} 76/100 (+2), ${VOX} 66/100 (-3).`,
    ].join('\n'),
    triggerReason: 'Scheduled daily digest for Wednesday 17 December',
    url: `${PROD_ORIGIN}/radar`,
    relevanceScore: 100,
    dedupeKey: 'daily_digest:example:2026-12-17',
  },
];

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const unescape = (text: string) => text.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity] ?? entity);

type Tag = 'b' | 'i' | 'code' | 'blockquote' | 'a';
type Node = string | { tag: Tag; children: Node[] };

/**
 * Telegram's HTML as the renderer writes it (b, i, code, blockquote and a, everything else escaped) as
 * React nodes, so the picture shows the real message. Links are drawn, not followed: it is an example.
 */
export function telegramHtmlToNodes(html: string): ReactNode[] {
  const root: Node[] = [];
  const stack: Array<{ tag: Tag; children: Node[] }> = [];
  const into = () => (stack.length ? stack[stack.length - 1]!.children : root);
  const pattern = /<(\/?)(b|i|code|blockquote|a)(?:\s+href="[^"]*")?>/g;
  let last = 0;
  for (const match of html.matchAll(pattern)) {
    if (match.index > last) into().push(unescape(html.slice(last, match.index)));
    last = match.index + match[0].length;
    const tag = match[2] as Tag;
    if (match[1]) {
      // A closing tag ends the innermost open one of its kind; anything left open is closed with it.
      const at = stack.map((open) => open.tag).lastIndexOf(tag);
      if (at >= 0) stack.length = at;
    } else {
      const element = { tag, children: [] as Node[] };
      into().push(element);
      stack.push(element);
    }
  }
  if (last < html.length) into().push(unescape(html.slice(last)));
  return draw(root);
}

function draw(nodes: Node[]): ReactNode[] {
  return nodes.map((node, key) => {
    if (typeof node === 'string') return node;
    const children = draw(node.children);
    switch (node.tag) {
      case 'b': return <strong key={key} className="font-semibold text-ink">{children}</strong>;
      case 'i': return <em key={key}>{children}</em>;
      case 'code': return <code key={key} className="font-mono text-xs">{children}</code>;
      case 'blockquote': return <span key={key} className="block border-l-2 border-blue-info pl-2">{children}</span>;
      default: return <span key={key} className="text-blue-info underline underline-offset-2">{children}</span>;
    }
  });
}

/** "What reaches you": the chat a connected account sees, drawn from the real Telegram renderer. */
export function TelegramPreview() {
  return (
    <section aria-labelledby="telegram-preview" className="space-y-2">
      <h2 id="telegram-preview" className={kitLabelClass}>What reaches you</h2>
      <DataLabel kind="example" phrase="Made-up names and prices" />
      <div className="terminal-panel overflow-hidden rounded-panel">
        <div className="flex items-center gap-3 border-b border-line px-4 py-2">
          <BrandLogo size={28} />
          <p className="text-sub font-semibold text-ink">Lyra <span className="text-xs font-normal text-ink-3">bot</span></p>
        </div>
        <ul className="space-y-3 bg-well p-3">
          {PREVIEW_EVENTS.map((event) => (
            <li key={event.id} className="max-w-[92%] whitespace-pre-wrap break-words rounded-card bg-panel px-3 py-2 text-sm leading-5 text-ink-2">
              {telegramHtmlToNodes(buildTelegramTextForEvent(event))}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-xs text-ink-2">A level you set and the daily digest, as Telegram shows them to a connected account.</p>
    </section>
  );
}
