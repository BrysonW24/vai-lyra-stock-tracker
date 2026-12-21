'use client';

import { Sentences } from '@/components/Sentences';
import type { AlertStatusWord } from '@/lib/alert-status';
import type { HomeAccount } from '@/lib/home-account';
import { useEffect, useState, type ReactNode } from 'react';
import { OfferCard, StatusCard } from '@/components/ScreenKitCards';
import { TelegramLogo } from '@/components/TelegramLogo';

/** Set on this device when the reader closes the card. Home and Updates both honour it. */
export const TELEGRAM_OFFER_KEY = 'lyra.telegramOffer.dismissed';

/**
 * When the two summaries arrive, for a reader in Sydney: nightly-maintenance.yml sends them at 22:05 UTC,
 * Monday to Friday, and the weekly one on Friday. No clock time, because it moves with daylight saving
 * (Lyra-comms, 21 Dec). If reader guides are turned on (ENABLE_READER_GUIDE or ENABLE_SCHEDULED_UPDATES),
 * each reader's own days and times apply and these lines need to change.
 */
const DAILY_WHEN = 'Tuesday to Saturday mornings';
const WEEKLY_WHEN = 'Saturday morning';

/** The word the header and Notifications give for the same settings, less the "Alerts" the row's name already says. */
const ALERTS_VALUE: Record<AlertStatusWord, string> = {
  'Alerts on': 'On',
  'Alerts off': 'Off',
  'Briefs only': 'Briefs only',
  'Not set': 'Not set',
};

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
    const alerts = summary.alerts ?? (summary.instant ? 'Alerts on' : 'Alerts off');
    return (
      <StatusCard
        icon={<TelegramLogo size={36} />}
        title="Telegram is on"
        line={summary.muted ? 'Messages are muted' : 'Connected to your account'}
        rows={[
          { name: 'Alerts on your names', second: 'Your levels and holdings', value: ALERTS_VALUE[alerts] },
          { name: 'Daily summary', second: DAILY_WHEN, value: summary.daily ? 'On' : 'Off' },
          { name: 'Weekly review', second: WEEKLY_WHEN, value: summary.weekly ? 'On' : 'Off' },
        ]}
        link={{ label: 'Manage', href: '/account/notifications' }}
      />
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
      quiet={!primary}
    />
  );
}
