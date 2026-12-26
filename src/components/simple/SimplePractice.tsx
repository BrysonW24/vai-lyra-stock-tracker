import { Bot } from 'lucide-react';
import { HeadlineFigure } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { markSourceWords, rateSourceWords } from '@/lib/mark-price';
import { moneyNamed } from '@/lib/money-named';
import { whyNoTotal } from '@/lib/trading/no-total-words';
import type { PaperAccountSummary } from '@/lib/trading/paper-account-store';

/** The practice account's change since it started, in its own currency and as a percentage. Null when it has no starting figure. */
export function practiceChange(account: Pick<PaperAccountSummary, 'equity' | 'startingEquity' | 'currency'>): { text: string; tone: 'up' | 'down' | 'flat' } | null {
  if (!(account.startingEquity > 0)) return null;
  const diff = account.equity - account.startingEquity;
  const pct = (diff / account.startingEquity) * 100;
  const sign = diff > 0 ? '+' : diff < 0 ? '-' : '';
  const money = moneyNamed(Math.abs(diff), account.currency ?? 'USD');
  return { text: `${sign}${money} (${sign}${Math.abs(pct).toFixed(1)}%) since you started`, tone: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat' };
}

/**
 * "Practice trading" on Home: pretend money, said as pretend money with its currency named, so it is never read as the real book.
 * How many trades are open and closed is on its page. No trades yet is the header alone and a way into the first one.
 */
export function SimplePractice({ account }: { account: PaperAccountSummary | null }) {
  // Not read is not "no trades yet".
  if (!account) return <SimpleSection title="Practice trading" icon={Bot} group="practice" sub="Could not be read just now" href="/paper-bot" linkLabel="Open practice trading" />;
  const hasTraded = account.fillCount > 0 || account.openPositions > 0;
  if (!hasTraded) {
    return <SimpleSection title="Practice trading" icon={Bot} group="practice" sub="No practice trades yet" href="/paper-bot?tour=true" linkLabel="Start your first practice trade" />;
  }
  // Money in two currencies with no rate between them has no total, nor has an account with a sale whose result is not known.
  if (account.notCounted) {
    return <SimpleSection title="Practice trading" icon={Bot} group="practice" sub={account.splitsUnread ? `No total: Lyra ${whyNoTotal(account)}` : `No total: no exchange rate for ${account.notCounted.join(', ')}`} href="/paper-bot" linkLabel="Open practice trading" />;
  }
  // A share with no price is counted at what it was bought for, so the change is not a measurement: as on the page, it is left out.
  const missing = account.positions.some((position) => position.priceMissing);
  const change = missing ? null : practiceChange(account);
  const splitsUnread = account.positions.some((position) => position.splitsUnread);
  // Where the prices are from and which close, as the practice page says it.
  const prices = account.positions.some((position) => !position.priceMissing) ? markSourceWords(account.priceSessions ?? []) : null;
  const notes = [...(splitsUnread ? ['Share splits could not be read, so that position is valued at entry'] : missing ? ['A price is missing, so that position is valued at entry'] : []), ...(prices ? [prices] : []), ...rateSourceWords(account.rates)];
  return (
    <SimpleSection title="Practice trading" icon={Bot} group="practice" sub="Pretend money" href="/paper-bot" linkLabel="Open practice trading">
      <div className="pb-2">
        <HeadlineFigure value={moneyNamed(account.equity, account.currency ?? 'USD')} change={change?.text} tone={change?.tone} />
        {notes.map((note) => <p key={note} className="text-xs text-ink-3">{note}</p>)}
      </div>
    </SimpleSection>
  );
}
