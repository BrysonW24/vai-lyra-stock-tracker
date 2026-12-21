/**
 * The live figures behind three sections of the reads and of the Full read page: the companies that
 * moved most (small and large), the week's largest government contracts, and the themes' places this
 * week against last. SERVER-ONLY.
 *
 * Each comes from its own reader, owned by the data side, and each can fail alone: a reader that has
 * nothing, fails or runs out of time leaves its own section out and the others stand. Nothing here
 * works a figure out. It only hands the readers' answers over in the shape the reads take.
 */
import { plainDescription, readNewContracts, type NewContractList } from '@/lib/ingestion/new-contracts';
import { capMovers, shortName, type CapGroup } from '@/lib/market/cap-movers';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { readThemeRanks, type ThemeRanks } from '@/lib/world/theme-ranks';
import type { CapMove, GovContracts, PulseInputs, ThemeRank } from './pulse-inputs';

/** The longest a contract's purpose runs in a read (pulse-inputs.ts). */
const PURPOSE_CHARS = 100;

type Db = Parameters<typeof capMovers>[0];

/** With no database the readers' own failure paths apply: stored news is "not read", contracts are "unavailable". */
const NO_DB: Db = {
  from: () => {
    throw new Error('no database');
  },
};

export interface PulseReaders {
  movers: (db: Db, options: { now: number; deadlineMs?: number }) => Promise<{ small: CapGroup; large: CapGroup }>;
  contracts: (db: Db, now: Date) => Promise<NewContractList>;
  themes: (ms: number) => Promise<ThemeRanks>;
}

const READERS: PulseReaders = { movers: capMovers, contracts: (db, now) => readNewContracts(db, now), themes: readThemeRanks };

/** What the contracts' reader writes when a record says nothing about what was bought. */
const NO_PURPOSE = plainDescription('', undefined);

/** Whole words, marked as cut. A record that says nothing has no purpose to print. */
function purposeOf(description: string): string | null {
  const text = description.replace(/\s+/g, ' ').trim();
  if (!text || text === NO_PURPOSE) return null;
  return text.length <= PURPOSE_CHARS ? text : `${text.slice(0, PURPOSE_CHARS - 3).replace(/\s+\S*$/, '').replace(/[\s,;:-]+$/, '')}...`;
}

export function capMoves(group: CapGroup): CapMove[] | null {
  if (group.status !== 'ok' || !group.movers.length) return null;
  return group.movers.map((mover) => ({
    symbol: mover.symbol,
    name: shortName(mover.name),
    changePct: mover.dayPct,
    session: mover.session,
    trading: mover.trading,
    news: mover.headline ? { text: mover.headline.headline, source: mover.headline.source, url: mover.headline.url || null, at: mover.headline.at } : null,
    newsRead: mover.newsRead,
  }));
}

export function govContracts(list: NewContractList): GovContracts | null {
  if (list.status !== 'ok' || !list.contracts.length) return null;
  return {
    covers: list.coverageShort,
    items: list.contracts.map((contract) => ({
      id: contract.id,
      date: contract.awardedOn,
      agency: contract.agency,
      recipient: contract.recipient,
      symbol: contract.tickers[0] ?? null,
      amountUsd: contract.amountUsd,
      purpose: purposeOf(contract.description),
      url: contract.sourceUrl,
    })),
  };
}

export function themeRanks(ranks: ThemeRanks): ThemeRank[] | null {
  if (ranks.status !== 'ok' || !ranks.themes.length) return null;
  return ranks.themes.map((theme) => ({ id: theme.theme, label: theme.label, avg5d: theme.avg5d, count: theme.count, down5d: theme.down5d, rank: theme.rankNow, rankWeekAgo: theme.rankWeekAgo }));
}

/**
 * The reads' `pulse` source. `deadlineMs` caps the company moves, the slow one (a quote for each
 * company): past it, the read goes without them.
 *
 * The day the themes run to is left to the read, which takes it from the US shares on its own board
 * (pulse-inputs.ts usSession): the ranks' own date is the newest close in any market, which can be a
 * day ahead of the US figures. So the newest US close among them is what is handed over as
 * `themesAsOf`, and the read leaves out ranks whose US figures are older than its board
 * (read-sources.ts freshRanks).
 */
export function livePulse(client: SupabaseLike | null, options: { deadlineMs?: number } = {}, readers: PulseReaders = READERS): (ms: number) => Promise<PulseInputs> {
  const db: Db = client ?? NO_DB;
  return async (ms) => {
    const [movers, contracts, themes] = await Promise.all([
      readers.movers(db, { now: ms, deadlineMs: options.deadlineMs }).catch(() => null),
      readers.contracts(db, new Date(ms)).catch(() => null),
      readers.themes(ms).catch(() => null),
    ]);
    const usClose = themes?.status === 'ok' ? themes.usAsOf : null;
    return {
      smallCaps: movers ? capMoves(movers.small) : null,
      largeCaps: movers ? capMoves(movers.large) : null,
      govContracts: contracts ? govContracts(contracts) : null,
      // Ranks with no recorded US close have no day the read could check them against: they are not sent.
      themeRanks: themes && usClose ? themeRanks(themes) : null,
      themesAsOf: usClose,
    };
  };
}
