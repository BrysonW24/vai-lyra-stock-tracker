import Link from 'next/link';
import { KeyRound } from 'lucide-react';

/**
 * Where a reader's data lives, in the words agreed for the founder. It sat under the scan list; the
 * scan-list render has no room for it, so it opens the Stored data page instead (one tap from the
 * Scan list). No word of it changed in the move.
 */
/** The Solo paragraph, one sentence to a line of code, joined by a space: the words on the screen are unchanged. */
const SOLO_SENTENCES = [
  'This build has no database.',
  'Your holdings and watchlist are saved in this browser only.',
  'Lyra looks up prices and splits by ticker symbol.',
  'If you add the Daily brief to Home, it sends our server a short summary of your book when it opens.',
  "When you ask the AI a question, your book goes with it if you use your own key; with Lyra's free model it goes only after you tick Include my book, which is off until you do.",
  'A trade you type into the chat is sent to our server to be read.',
];

export function WhereYourDataLives({ solo }: { solo: boolean }) {
  return (
          <div className="terminal-panel rounded-panel p-4">
            <div className="flex items-center gap-2">
              <KeyRound size={16} className="text-accent" />
              <h2 className="text-body font-semibold text-ink">Where your data lives</h2>
            </div>
            <p className="mt-3 text-xs leading-5 text-ink-3">
              {solo
                ? SOLO_SENTENCES.join(' ')
                : "RSI, MACD, scores, action states, portfolio risk, watchlist triggers, and alerts are worked out by Lyra's scanner, not on this screen."}
            </p>
            <p className="mt-2 text-xs leading-5 text-ink-3">
              Your name, AI key and notifications are in{' '}
              <Link href="/account" className="inline-flex items-center font-medium text-accent underline-offset-2 hover:underline min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11">
                Account settings
              </Link>
              .
            </p>
          </div>
  );
}
