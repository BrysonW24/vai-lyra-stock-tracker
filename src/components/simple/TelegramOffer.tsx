'use client';

import Link from 'next/link';
import { Sentences } from '@/components/Sentences';
import type { HomeAccount } from '@/lib/home-account';
import { useEffect, useState, type ReactNode } from 'react';
import { OfferCard } from '@/components/ScreenKitCards';
import { TelegramLogo } from '@/components/TelegramLogo';
import { useSetupRowPrimary } from '@/components/simple/SetupRowSlot';

/** Set on this device when the reader closes the card. Home and Updates both honour it. */
export const TELEGRAM_OFFER_KEY = 'lyra.telegramOffer.dismissed';

/**
 * "Get Lyra on Telegram" on Home. Connect opens the alert settings, where the one-tap Telegram link
 * is. The X hides it on this device. A connected account gets its actual preferences on Home
 * instead of the invitation. Updates can add a sample message to its invitation.
 */
export function TelegramOffer({ connected, preview, primary = true, summary }: {
  connected: boolean | null;
  preview?: ReactNode;
  primary?: boolean;
  summary?: HomeAccount['telegramSummary'];
}) {
  // Connect is the screen's one gradient button, unless the setup row on screen has a gradient
  // button of its own: then Connect turns quiet beside it (revision 3, First day).
  const setupRowPrimary = useSetupRowPrimary();
  const [hidden, setHidden] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      setHidden(window.localStorage.getItem(TELEGRAM_OFFER_KEY) === '1');
    } catch {
      setHidden(false);
    }
  }, []);
  if (connected === null || hidden !== false) return null;
  if (connected) {
    if (!summary) return null;
    // The alerts row says what the header and Notifications say for the same settings.
    const rows = [
      ['Alerts', summary.alerts ?? (summary.instant ? 'On' : 'Off')],
      ['Daily summary', summary.daily ? 'On' : 'Off'],
      ['Weekly review', summary.weekly ? 'On' : 'Off'],
    ] as const;
    return (
      <section className="terminal-panel overflow-hidden rounded-panel">
        <div className="flex items-center gap-3 p-4">
          <TelegramLogo size={36} />
          <div>
            <h2 className="text-body font-semibold text-ink">Telegram is on</h2>
            <p className="text-sub text-ink-2">{summary.muted ? 'Messages are muted' : 'Connected to your account'}</p>
          </div>
        </div>
        <dl>
          {rows.map(([label, value]) => (
            <div key={label} className="flex min-h-[52px] items-center justify-between gap-3 border-t border-line px-4">
              <dt className="text-body font-semibold text-ink">{label}</dt>
              <dd className="text-body text-ink-2">{value}</dd>
            </div>
          ))}
        </dl>
        <Link href="/account/notifications" className="flex min-h-11 items-center border-t border-line px-4 text-sub font-medium text-blue-info">Manage</Link>
      </section>
    );
  }
  const dismiss = () => {
    setHidden(true);
    try {
      window.localStorage.setItem(TELEGRAM_OFFER_KEY, '1');
    } catch {
      /* the card still goes for this visit */
    }
  };
  return (
    <OfferCard
      icon={<TelegramLogo size={36} />}
      title="Get Lyra on Telegram"
      line="Alerts on your names, and a summary each morning"
      action={{ label: 'Connect Telegram', href: '/account/notifications' }}
      under={<Sentences plain headline="Free." lines={['Two taps in Telegram.']} />}
      preview={preview}
      onDismiss={dismiss}
      quiet={!primary || setupRowPrimary}
    />
  );
}
