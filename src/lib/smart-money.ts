/**
 * Smart Money - small caps catching government / big-tech / big-AI money.
 *
 * This is a NEWS-driven signal (who is backing which small cap), not price math - so
 * unlike the rest of Lyra it can't be derived from the deterministic engine. SAMPLE
 * shape for now; the live version wires Finnhub news -> AI gateway extraction into the
 * same SmartMoneyItem contract. Entries below are ILLUSTRATIVE (see SMART_MONEY_IS_SAMPLE)
 * so the design can be reviewed without asserting unverified live backing claims.
 */

// The editorial data now lives in content/smart-money.jsonl and is compiled into
// src/lib/generated/smart-money.json by scripts/build-content.mjs. Edit the JSONL,
// not this file, to change the smart-money entries.
import smartMoneyData from '@/lib/generated/smart-money.json';
import { localDayIso, writtenDay } from '@/lib/local-day';

export type Backer = 'government' | 'big-tech' | 'big-ai';

export interface SmartMoneyItem {
  ticker: string;
  company: string;
  backer: Backer;
  backerName: string;
  /** Plain-English news catalyst (the "why it's here"). */
  catalyst: string;
  /** ISO date the catalyst surfaced. */
  date: string;
  source: string;
  /** The headline's own link, when the item was read from a live feed. */
  url?: string;
  /** The day someone opened `url` and checked this row against it. A row without it is an example. */
  checkedOn?: string;
  /** The headline as the feed wrote it, when the item was read from a live feed: `catalyst` is a summary of it. */
  headline?: string;
}

/** True for a row nobody has checked against a source: it is never counted as backing. */
export const isExampleRow = (row: SmartMoneyItem): boolean => SMART_MONEY_IS_SAMPLE && !row.checkedOn;

/** True until the live Finnhub-news -> AI-extraction pipeline replaces the sample. */
export const SMART_MONEY_IS_SAMPLE = true;

export const SMART_MONEY: SmartMoneyItem[] = smartMoneyData as SmartMoneyItem[];

/** The day of a feed time in Sydney, short: "11 Dec". The server and the reader's browser print the same text. */
export const eventDay = (iso: string) => writtenDay(localDayIso(new Date(iso), 'Australia/Sydney')).replace(/ \d{4}$/, '');

const plainName = (name: string) =>
  name.toLowerCase().replace(/\b(?:inc|corp|corporation|ltd|limited|plc|co|company|holdings|class [a-z])\b\.?/g, '').replace(/[^a-z0-9]/g, '');

/**
 * Whether the scan list's company is the one an event names. The model writes an event's ticker, and a wrong one
 * could be another company's, so the scan list's group and score are used only when the two names agree.
 */
export function sameCompany(event: string, listed: string | null | undefined): boolean {
  const [a, b] = [plainName(event), plainName(listed ?? '')];
  return a.length > 2 && b.length > 2 && (a.startsWith(b) || b.startsWith(a));
}

/** Money changing hands. */
const MONEY = /\b(?:invest(?:s|ed|ing|ment|ments)?|stakes?|contracts?|awards?|awarded|grants?|funding|funded|financ(?:es|ed|ing)|loans?|backs|backed|backing|subsid(?:y|ies)|orders?|deals?|offtake)\b/i;

/** Who backs: a government body, a big-tech company or a big-AI lab. */
const BACKER = /\b(?:government|pentagon|department of (?:defen[cs]e|energy|war|commerce)|DoD|DOE|NASA|DARPA|army|navy|air force|space force|CHIPS Act|Microsoft|Apple|Alphabet|Google|Amazon|AWS|Meta|Nvidia|OpenAI|Anthropic|xAI|Oracle|IBM|SoftBank)\b/i;

/**
 * Which of the latest headlines are about backing, when the extraction step could not run.
 *
 * A backing event is a company receiving money - an investment, a stake, a contract, a grant, an order or a loan -
 * from a government body, a big-tech company or a big-AI lab (the extraction prompt's own definition). Without the
 * model, a headline counts only when it names both: a money word and a backer. General world news (oil, rates,
 * film studios) names neither, so it no longer fills /smart-money: on 20 Dec about 44 such headlines did, and none
 * was about backing (walk, live 0.545.0). Deterministic, no network, no model.
 */
export function aboutBacking(headline: string): boolean {
  return MONEY.test(headline) && BACKER.test(headline);
}
