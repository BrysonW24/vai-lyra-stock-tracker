import { Bell } from 'lucide-react';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { TickerRow } from '@/components/ScreenKit';
import { companyLine } from '@/lib/home-words';
import type { DashboardData } from '@/types/scanner';
import type { HomeAccount } from '@/lib/home-account';
import { moneyNamed } from '@/lib/money-named';
import { currencyForSymbol } from '@/lib/symbols';
import { listingOf } from '@/lib/price-as-of';

/** Holdings and strong setups send alerts too, so a count of price levels alone never says that no alerts are on. */
const NO_LEVELS = { none: 'No price levels set', off: 'Price level alerts are off', muted: 'Price levels are muted' };

/** The one line, as the worker would send alerts now. */
export function alertsLine(alerts: NonNullable<HomeAccount['alerts']>): string {
  if (alerts.state === 'off') return 'Off for every name';
  if (alerts.state === 'muted') return 'Muted for every name';
  if (alerts.state === 'briefs') return 'Briefs only, no stock alerts';
  const names = `${alerts.names} ${alerts.names === 1 ? 'name' : 'names'}`;
  if (alerts.levels) return alerts.levels === 'on' ? `Price levels on ${names}` : NO_LEVELS[alerts.levels];
  return alerts.names === 0 ? 'No alerts on yet' : `On for ${names}`;
}

// Use the saved alert type, and the level stored with the alert when it went out ("Below US$170.00",
// revision 3), never today's price or a level that the reader may since have edited.
function alertLabel(type: string, symbol: string, payload: Record<string, unknown> | null) {
  const level = typeof payload?.target_price === 'number' && Number.isFinite(payload.target_price) ? ` ${moneyNamed(payload.target_price, currencyForSymbol(symbol))}` : ' level';
  if (type === 'reader_level_below') return `Below${level}`;
  if (type === 'reader_level_above') return `Above${level}`;
  const move = /^(?:watchlist|portfolio)_price_move_(up|down)_(\d+)$/.exec(type);
  return move ? `${move[1] === 'up' ? 'Up' : 'Down'} ${move[2]}%` : null;
}

/** True only when the reader's own book was read and holds nothing: no holdings and no watched names. */
function nothingAdded(data?: DashboardData): boolean {
  return Boolean(data && data.mode === 'supabase' && !data.unavailable && data.portfolio.length === 0 && data.watchlist.length === 0);
}

/**
 * Only confirmed sends for the reader's own names can unfold below the summary. Left out when it was
 * not read (signed out included), and when the reader has added nothing at all, as revision 3's First
 * day draws it. A reader with holdings only keeps it, with any sends (Lyra-check-a, 21 Dec).
 */
export function SimpleAlerts({ alerts, data }: { alerts: HomeAccount['alerts']; data?: DashboardData }) {
  if (alerts === null || nothingAdded(data)) return null;
  const delivered = !data || data.mode !== 'supabase' || data.unavailable ? [] : data.alerts.flatMap((alert) => {
    if (alert.sentStatus !== 'sent' || !alert.sentAt || !alert.symbol) return [];
    const label = alertLabel(alert.alertType, alert.symbol, alert.payload);
    const stamp = Date.parse(alert.sentAt);
    if (!label || !Number.isFinite(stamp)) return [];
    const symbol = alert.symbol;
    const company = data.tickers.find((row) => row.symbol === symbol)?.companyName ?? symbol;
    const value = new Date(stamp).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: listingOf(symbol).zone });
    return [{ symbol, company: companyLine(data, symbol, company), label, value, stamp }];
  }).sort((a, b) => b.stamp - a.stamp).slice(0, 3);
  return (
    <SimpleSection
      title="Your alerts"
      icon={Bell}
      href="/account/notifications"
      linkLabel="Open alert settings"
      sub={alertsLine(alerts)}
      expandable={delivered.length > 0}
      rows
    >
      {delivered.length > 0 && (
        <ul aria-label="Recent alerts sent, dated where each stock trades">
          {delivered.map(({ symbol, company, value, label }, index) => (
            <TickerRow key={index} symbol={symbol} company={company} value={value} sub={label} />
          ))}
        </ul>
      )}
    </SimpleSection>
  );
}
