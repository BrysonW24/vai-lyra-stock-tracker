import type { GovAward } from '@/lib/gov-awards';

/** The row stored for one award (migrations 095 and 122): as read, with its source, link and time read. */
export function awardRow(award: GovAward, readAt: string) {
  return {
    id: award.id,
    region: award.region,
    kind: award.kind,
    agency: award.agency,
    recipient: award.recipient,
    tickers: award.tickers,
    theme: award.theme,
    amount_text: award.amount,
    amount_usd: award.amountUsd ?? null,
    award_date: /^\d{4}-\d{2}-\d{2}$/.test(award.date) && award.date > '1971-01-01' ? award.date : null,
    summary: award.summary,
    source_name: award.source.name,
    source_url: award.source.url,
    // Each company is read on its own, so a row carries its own time.
    read_at: award.readAt ?? readAt,
  };
}

/** Only awards read from the live source are kept; the curated sample is not a record of anything read. */
export const isLiveAward = (award: GovAward) => award.id.startsWith('usa-');

interface AwardsTable {
  from: (table: string) => { upsert: (rows: unknown[], options: { onConflict: string }) => PromiseLike<{ error: { message: string } | null }> };
}

/** Keep the live awards. Never throws: a failed write must not break the route that warms the cache. */
export async function storeLiveAwards(client: AwardsTable | null, awards: GovAward[], readAt: string): Promise<number> {
  const rows = awards.filter(isLiveAward).map((award) => awardRow(award, readAt));
  if (!client || rows.length === 0) return 0;
  try {
    const { error } = await client.from('gov_awards').upsert(rows, { onConflict: 'id' });
    return error ? 0 : rows.length;
  } catch {
    return 0;
  }
}
