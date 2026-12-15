'use client';

import { useState } from 'react';
import { PROD_ORIGIN } from '@/lib/community-contract';
import { buildSlackTextForEvent } from '@/lib/notifications/slack-templates';
import { buildTelegramTextForEvent } from '@/lib/notifications/telegram-templates';
import type { NotificationEvent, VoiceId } from '@/lib/notifications/types';
import { ChannelLogo } from './ChannelLogo';

// Same fields as _route_signal_alert and notification_dispatch.py. The scanner
// passes the signal score as relevance, without a second score or evidence list.
const score = 78;
export const SAMPLE_SIGNAL: NotificationEvent = {
  id: 'preview',
  type: 'signal_alert',
  severity: 'medium',
  userId: 'preview',
  triggerReason: 'New strong setup.',
  title: 'NVDA strong setup',
  body: `Score ${score}/100 (+6), RSI 42, MACD hist -0.12, vol 2.4x`,
  evidenceRefs: [],
  relatedEntityType: 'symbol',
  relatedEntityId: 'NVDA',
  relevanceScore: score,
  dedupeKey: 'preview',
  idempotencyKey: 'preview',
  url: `${PROD_ORIGIN}/tickers/NVDA`,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const channels = ['telegram', 'slack'] as const;
type PreviewChannel = typeof channels[number];

// Render only the inline styles in a signal message. No HTML injection, network
// requests, live links or engagement tracking, even for a name containing markup.
function telegramText(text: string) {
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

function TelegramLine({ line }: { line: string }) {
  const pieces = line.split(/(<b>.*?<\/b>|<i>.*?<\/i>|<code>.*?<\/code>|<a href="[^"]*">.*?<\/a>)/g);
  return pieces.map((part, i) => {
    if (part.startsWith('<b>')) return <strong key={i}>{telegramText(part.slice(3, -4))}</strong>;
    if (part.startsWith('<i>')) return <em key={i}>{telegramText(part.slice(3, -4))}</em>;
    if (part.startsWith('<code>')) return <code key={i}>{telegramText(part.slice(6, -7))}</code>;
    if (part.startsWith('<a ')) return <span key={i} className="text-blue-info">{telegramText(part.slice(part.indexOf('>') + 1, -4))}</span>;
    return telegramText(part);
  });
}

function SlackLine({ line }: { line: string }) {
  const text = line.replace(/^:dart:/, '🎯');
  if (text.startsWith('_') && text.endsWith('_')) return <em>{text.slice(1, -1)}</em>;
  return text.split(/(\*[^*]+\*|`[^`]+`|<[^|>]+\|[^>]+>)/g).map((part, i) => {
    if (part.startsWith('*')) return <strong key={i}>{part.slice(1, -1)}</strong>;
    if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith('<')) return <span key={i} className="text-blue-info">{part.slice(part.indexOf('|') + 1, -1)}</span>;
    return part;
  });
}

export function VoicePreview({ voice, firstName }: { voice: VoiceId; firstName?: string }) {
  const [channel, setChannel] = useState<PreviewChannel>('telegram');
  const telegram = channel === 'telegram';
  const render = telegram ? buildTelegramTextForEvent : buildSlackTextForEvent;
  const message = render(SAMPLE_SIGNAL, { voice, name: firstName });
  return (
    <div className="min-w-0 rounded-control bg-well p-3 text-sub text-ink">
      <h3 className="font-semibold">Sample alert</h3>
      <div role="group" aria-label="Preview channel" className="my-2 flex gap-1">
        {channels.map((item) => (
          <button key={item} type="button" aria-pressed={channel === item} onClick={() => setChannel(item)}
            className="inline-flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-cell border border-transparent font-medium text-ink-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-focus aria-pressed:border-line aria-pressed:bg-panel aria-pressed:text-ink">
            <ChannelLogo channel={item} size={20} />
            {item === 'telegram' ? 'Telegram' : 'Slack'}
          </button>
        ))}
      </div>
      <div role="group" aria-live="polite" aria-label={telegram ? 'Telegram example' : 'Slack example'}
        className="rounded-panel border border-line bg-panel p-3 leading-snug [overflow-wrap:anywhere]">
        {message.split('\n').map((line, i) => {
          if (!line) return <div key={i} className="h-2" />;
          const quote = telegram ? line.startsWith('<blockquote>') : line.startsWith('> ');
          return (
            <div key={i} className={quote ? 'border-l-2 border-blue pl-2' : undefined}>
              {telegram
                ? <TelegramLine line={quote ? line.slice(12, -13) : line} />
                : <SlackLine line={quote ? line.slice(2) : line} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
