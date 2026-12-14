'use client';

import { useEffect, useState } from 'react';
import { OfferCard } from '@/components/ScreenKitCards';
import { TelegramLogo } from '@/components/TelegramLogo';

/** Set on this device when the reader closes the card. Home and Updates both honour it. */
export const TELEGRAM_OFFER_KEY = 'lyra.telegramOffer.dismissed';

/**
 * "Get Lyra on Telegram" on Home. Connect opens the alert settings, where the one-tap Telegram link
 * is. The X hides it on this device. Not drawn for a reader whose account already has Telegram, nor
 * until this device's choice has been read. Its button is the quiet one: Home keeps no gradient.
 */
export function TelegramOffer({ connected }: { connected: boolean }) {
  const [hidden, setHidden] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      setHidden(window.localStorage.getItem(TELEGRAM_OFFER_KEY) === '1');
    } catch {
      setHidden(false);
    }
  }, []);
  if (connected || hidden !== false) return null;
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
      under="Free, two taps in Telegram"
      onDismiss={dismiss}
      quiet
    />
  );
}
