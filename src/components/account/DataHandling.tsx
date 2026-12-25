'use client';

import { PageHeader } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { SOLO_TRADE_SENT } from '@/lib/solo-trade-words';
import { isSupabaseConfigured } from '@/lib/supabase/client';

/** Where Data and privacy's foot link goes. */
export const DATA_HANDLING_HREF = '/account/data/handling';
export const DATA_HANDLING_LABEL = 'How Lyra handles your data';

/**
 * The one promise about who sees a reader's data, said the same way everywhere (Lyra-comms, 24 and 25 Dec):
 * Data and privacy's foot, How Lyra handles your data, and the last step of setup.
 */
export const PRIVATE_TO_YOU = 'Private to you.';

/**
 * The privacy words, whole: what is kept on the device, what is saved to the account and what is sent
 * to an AI model. They are a privacy statement, so they are not shortened here. One sentence to a
 * part, so each is drawn on its own line.
 */
export function dataHandlingWords(solo: boolean): string[] {
  return solo
    ? [
        'Solo keeps your profile, preferences, board layout, watchlist, portfolio, trade log and any AI key in this browser.',
        'It has no account or cloud copy.',
        SOLO_TRADE_SENT,
        'Your book is sent to an AI model only when you ask about it with your own key, or with Include my book switched on in Ask Lyra, and it is never stored.',
      ]
    : [
        'On this device, Lyra keeps your profile, preferences, board layout and any AI key in local storage.',
        'When you are signed in, your profile, settings, watchlist and paper-trade history are also saved to your private Lyra account so they follow you across devices.',
        PRIVATE_TO_YOU,
      ];
}

/**
 * /account/data/handling (account-data.html: "the full privacy text moves whole to the page behind
 * How Lyra handles your data"). One card of words and the way back to Data and privacy.
 */
export function DataHandling() {
  const [first, ...rest] = dataHandlingWords(!isSupabaseConfigured());
  return (
    <div className="mx-auto max-w-xl space-y-2.5">
      <PageHeader backHref="/account/data" title={DATA_HANDLING_LABEL} />
      <section aria-label={DATA_HANDLING_LABEL} className="terminal-panel rounded-panel p-4">
        <p className="text-sub leading-relaxed text-ink-2">
          <Sentences plain headline={first} lines={rest} />
        </p>
      </section>
    </div>
  );
}
