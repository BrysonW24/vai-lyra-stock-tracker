/** Why a company moved: something Lyra holds, dated. Never written by a model. */
export interface MoveReason {
  kind: 'headline' | 'results' | 'award' | 'listing' | 'filing';
  /** The headline or a plain fact, at most 140 characters, not HTML-escaped. */
  text: string;
  source: string;
  url: string | null;
  /** When it was published, ISO. The read uses it only when it is under 24 hours old. */
  at: string;
}

/** One company's last completed session. */
export interface CapMove {
  symbol: string;
  name: string;
  /** Close against the close before it, in percent. */
  changePct: number;
  /** The session the move belongs to, YYYY-MM-DD in the exchange's own time zone. */
  session: string;
  /** The newest reason on file, or null: the read then says "no news found". */
  reason: MoveReason | null;
  /** False when no news source answered, so a missing reason is not "no news found". */
  newsRead?: boolean;
}

export interface GovContract {
  /** Stable across reads: the 7-day "already sent" check uses it. */
  id: string;
  /** The day of the award or change, YYYY-MM-DD. */
  date: string;
  agency: string;
  recipient: string;
  /** The listed company behind the recipient when Lyra knows it, else null. */
  symbol: string | null;
  amountUsd: number;
  /** What it is for, at most 100 characters, or null. */
  purpose: string | null;
  url: string;
}

export interface GovContracts {
  /** Largest first, at most 5. */
  items: GovContract[];
  /** Which departments the list covers, in one short sentence a reader sees. */
  covers: string;
}

/** A theme's place by five-session average, now and one week ago. */
export interface ThemeRank {
  id: string;
  label: string;
  avg5d: number;
  /** How many of its names were read, and how many of those fell. */
  count: number;
  down5d: number;
  /** 1 = the largest rise. */
  rank: number;
  /** Its place five sessions earlier, or null when there was no reading then. */
  rankWeekAgo: number | null;
}

export interface PulseInputs {
  /** Largest moves first, either direction, at most 10, all from one session. */
  smallCaps?: CapMove[] | null;
  largeCaps?: CapMove[] | null;
  govContracts?: GovContracts | null;
  themeRanks?: ThemeRank[] | null;
}
