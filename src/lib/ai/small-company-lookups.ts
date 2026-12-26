/**
 * What Lyra's own stores hold for a question about small companies: which stand out and why, new government contracts,
 * who has filed to raise money, the news on a name, what could go wrong with it, how past setups turned out, and Home's
 * next idea for a goal. Pure: it puts reads into words. The reads are small-company-lookups-live.ts.
 *
 * Rules every line keeps:
 * - a figure goes with its source and its day, and a store that could not be read is said, never shown as none;
 * - a small company never goes without its RISK line (small-company-risk.ts);
 * - nothing says why a price moved, because Lyra does not record that;
 * - only stored records are used. The bundled samples (gov-awards.ts, insider-flow.ts) are never read here.
 */
import { askedNames } from '@/lib/ai/asked-names';
import { givesOrders, reportsFirst } from '@/lib/ai/news-lines';
import { plainStatus } from '@/lib/ai/plain-signal-words';
import { sourceText, usdInWords } from '@/lib/ai/company-research';
import { meansTicker, riskLine, smallCompanies } from '@/lib/ai/small-company-risk';
import { formatCurrency, formatSignedPercent } from '@/lib/format';
import { dayOfMove } from '@/lib/home-words';
import type { NewContractList } from '@/lib/ingestion/new-contracts';
import type { SourcedReason } from '@/lib/ingestion/sourced-reasons';
import type { IntelligenceDataset } from '@/lib/intelligence-live';
import { ideaSource, LIMIT_WORDS } from '@/lib/loop/idea';
import type { CardIdea } from '@/lib/loop/read-idea';
import { historyWords, type SignalHistory } from '@/lib/outcomes';
import { isPennyPrice, PENNY_UNDER_USD } from '@/lib/preferences/penny';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { byScoreDesc, isKnown, scorePhrase } from '@/lib/score-words';
import type { KeptFilings } from '@/lib/sec/filings-live';
import { companyHealth, HEALTH_NAMES, SHARES_UP_PCT } from '@/lib/sec/health';
import type { CompanyReading } from '@/lib/sec/read';
import { isStrongSetup } from '@/lib/strong-setups';
import { VOLUME_REASON_FROM, watchReasons } from '@/lib/watch-reasons';
import type { ThemeCompany } from '@/lib/world-radar';
import type { DashboardData, SignalRow } from '@/types/scanner';

const DAY_MS = 86_400_000;
const NEWS_DAYS = 7;
const MOST_NAMES = 5;
const MOST_CONTRACTS = 6;
const MOST_FILINGS = 8;
const MOST_HEADLINES = 3;

export type LookupTopic = 'standouts' | 'contracts' | 'raising' | 'news' | 'record' | 'goal';

const SMALL_WORDS = /\b(?:small(?:er)?|micro|tiny|penny)[- ]?(?:caps?|compan(?:y|ies)|stocks?|shares?|names?)\b/i;
const PENNY_WORDS = /\bpenny\b/i;
const TOPICS: Array<[LookupTopic, RegExp]> = [
  // Not an options or futures contract, nor an economy that is going to contract.
  ['contracts', /(?<!\b(?:options?|futures|to) )\bcontracts?\b(?! for difference)|\b(?:government|defen[cs]e) (?:awards?|money|deals?|spending|work|orders?)\b|\busaspending\b/i],
  ['raising', /\brais(?:e|es|ed|ing)\b[^.?!]{0,30}\b(?:money|capital|cash|funds?|funding)\b|\bfund(?:ing|[- ]?rais\w+)\b|\b(?:cap|capital|cash) rais\w+\b|\b(?:share|stock|secondary|rights?|entitlement) (?:offer(?:ing)?|issue)s?\b|\bplacements?\b|\bshare purchase plans?\b|\bdilut(?:e|es|ing|ion|ive)\b|\bdiluted\b(?! (?:eps|earnings|shares?)\b)|\b(?:issu|sell)ing (?:new |more )?shares\b/i],
  ['news', /\bnews\b|\bheadlines?\b|\bwhat (?:moved|happened)\b|\bwhy (?:is|did|has|are|was)\b[^.?!]{0,40}\b(?:up|down|mov\w+|jump\w*|fall\w*|fell|ris\w+|rose|drop\w*|surg\w+|spik\w+)\b/i],
  // What rose today is the scan's to say, not the record's.
  ['record', /\b(?:ideas?|setups?|signals?|picks?|calls?)\b(?![^.?!]*\btoday\b(?!['’]s))[^.?!]{0,40}\b(?:pay|paid|(?:make|made|lose|lost) (?:any )?money|work(?:ed)?|win|won|ris(?:e|en)|rose|turn(?:ed)? out|perform\w*|do (?:well|badly))\b|\btrack record\b|\b(?:hit|win|success) rate\b|\bhow (?:accurate|reliable|often right)\b[^.?!]{0,30}\b(?:lyra|you|scores?|ideas?|picks?|setups?|signals?)\b/i],
  // Asking for something to look at, not how far off the goal is.
  ['goal', /\b(?:look (?:at|into)|watch|ideas?|stocks?|names?|companies)\b[^.?!]{0,40}\bgoal\b|\b(?:start|help)\b[^.?!]{0,20}\b(?:for|towards?|with|reach|hit|get to)\b[^.?!]{0,10}\bgoal\b|\bgoal\b[^.?!]{0,40}\b(?:look (?:at|into)|watch|ideas?)\b/i],
];
/** "What is a small cap?", "What is a contract?" and "What does dilution mean?" ask for a meaning, not for names. */
const ASKS_MEANING = /^\s*what(?:(?:['’]s| is| are) (?:an? [\w-]+(?: [\w-]+)?|(?:small|micro|penny)[- ]?\w+)|(?: does| do) [^.?!]{1,40} mean)\s*\??\s*$/i;
/** "it", "this penny stock": about the name before or the open page. "This week" is not. */
const REFERS_BACK = /\b(?:it|its|that|them|they|this(?! (?:week|month|year|quarter|morning)))\b/i;

export interface LookupPlan {
  topics: LookupTopic[];
  /** Small companies the question is about, scanned or not. */
  named: string[];
  penny: boolean;
}

/** What to look up, or null when the question needs none of it: an ordinary question costs no read and sends no word. */
export function lookupPlan(questions: readonly string[], screen: string | null): LookupPlan | null {
  const last = questions.at(-1) ?? '';
  const rows = smallCompanies().map(({ symbol, name }) => ({ symbol, companyName: name }));
  const before = questions.slice(0, -1).at(-1) ?? '';
  // Two letters alone can be a place: "EU rules" is not enCore Energy, "EU stock" and "enCore" are.
  const meant = (symbol: string, text: string) =>
    symbol.length > 2 ||
    meansTicker(symbol, text) ||
    text.toLowerCase().includes(rows.find((row) => row.symbol === symbol)!.companyName.split(' ')[0]!.toLowerCase());
  const now = askedNames(rows, last, null).filter((symbol) => meant(symbol, last));
  // A typed name wins. "What could go wrong with it?" is about the name in the question before, or the open page.
  const named = now.length ? now : REFERS_BACK.test(last) ? askedNames(rows, before, screen).filter((symbol) => screen === `/tickers/${symbol}` || meant(symbol, before)) : [];
  if (!named.length && ASKS_MEANING.test(last)) return null;
  const penny = PENNY_WORDS.test(last);
  // News on any other company is already in its own evidence (company-research.ts).
  const topics = TOPICS.filter(([topic, words]) => words.test(last) && (topic !== 'news' || named.length > 0 || penny)).map(([topic]) => topic);
  const onSmallCaps = screen?.startsWith('/small-caps') && /\b(?:stands? out|interesting|worth)\b/i.test(last);
  if (!named.length && (SMALL_WORDS.test(last) || onSmallCaps)) topics.unshift('standouts');
  return topics.length || named.length ? { topics, named, penny } : null;
}

/** Words that could be asking for early or backed names. */
const SHORTLIST_WORDS = /\b(?:small|micro|penny|early|emerg\w+|shortlist|themes?|sectors?|companies|ideas?|fund(?:s|ed|ing)?|back(?:ed|ers?|ing)|stands? out|interesting|worth|line up|lines up|lining up|converg\w*|look (?:at|into))\b/i;

/** Whether the June shortlist could help: free models allow only so many words a minute, so other questions go without it. */
export function shortlistNeeded(questions: readonly string[], screen: string | null, plan: LookupPlan | null): boolean {
  return Boolean(plan) || /^\/(?:small-caps|themes)\b/.test(screen ?? '') || questions.slice(-2).some((question) => SHORTLIST_WORDS.test(question));
}

export interface LookupReads {
  /** Stored contracts and insider purchases by name. Undefined: not read. */
  reasons?: Record<string, SourcedReason[]>;
  contracts?: NewContractList;
  /** Null: nothing kept. Undefined: not read in time. */
  filings?: KeptFilings | null;
  news?: IntelligenceDataset;
  accounts?: Record<string, CompanyReading | null | undefined>;
  history?: Record<string, SignalHistory>;
  /** The idea Home's goal card shows. Undefined: not asked for, or not read in time. */
  idea?: CardIdea;
}

export interface LookupInput {
  plan: LookupPlan;
  data: Pick<DashboardData, 'mode' | 'unavailable' | 'signals' | 'watchlist' | 'portfolio'>;
  reads: LookupReads;
  /** The reader has a goal saved in their account. */
  goalSaved: boolean;
  solo?: boolean;
  now: Date;
}

export interface Lookups {
  text: string;
  /** For "How this answer was made": what was read, and what did not load. */
  read: string[];
  failed: string[];
}

/** The amount in full, and the short way when that is true of it, so an answer may say either. */
const usd = (amount: number) => {
  const short = usdInWords(amount);
  return `US$${Math.round(amount).toLocaleString('en-US')}${short ? ` (${short})` : ''}`;
};
const isoDay = (at: string) => new Date(at).toISOString().slice(0, 10);

/** One stored contract or insider purchase, with its figure, its day and its source. */
function reasonLine(reason: SourcedReason): string {
  if (reason.kind === 'insider_buy') {
    const who = { officer: 'an officer', director: 'a director', 'large owner': 'a large owner' }[reason.role];
    return `${who} bought ${reason.valueUsd ? `${usd(reason.valueUsd)} of shares` : 'shares'}, ${reason.dateIs} ${reason.date} (SEC Form 4)`;
  }
  const agency = sourceText(reason.agency, 110) ?? 'a US federal agency';
  const purpose = sourceText(reason.purpose, 220);
  return `a contract with ${agency}${reason.amountUsd ? `, ${usd(reason.amountUsd)} committed so far` : ', amount not on the record'}, ${reason.dateIs === 'started' ? 'work from' : 'signed'} ${reason.date}${purpose ? `, for: ${purpose}` : ''} (USAspending)`;
}

type Headline = { day: string; line: string };

/** The stored lines on a name that Ask may give, chosen as Ask's other news lines are, and whether any were left out. */
function headlinesFor(symbol: string, news: IntelligenceDataset | undefined, now: Date): { given: Headline[]; leftOut: boolean } {
  if (news?.source !== 'live') return { given: [], leftOut: false };
  const stored = news.feed.filter((story) => {
    const age = now.getTime() - Date.parse(story.publishedAt);
    return story.tickers.includes(symbol) && age >= 0 && age <= NEWS_DAYS * DAY_MS;
  });
  const kept = stored.filter((story) => !givesOrders(story.headline) && sourceText(story.headline, 220) && sourceText(story.sourceName, 72));
  return {
    leftOut: kept.length < stored.length,
    given: kept.sort(reportsFirst).slice(0, MOST_HEADLINES).map((story) => {
      const day = isoDay(story.publishedAt);
      return { day, line: `headline of ${day}, ${sourceText(story.sourceName, 72)}: ${sourceText(story.headline, 220)}` };
    }),
  };
}

const scanDay = (row: SignalRow) => row.scoredDay ?? (Number.isFinite(Date.parse(row.lastUpdated)) ? isoDay(row.lastUpdated) : null);

/** The scan's own figures for a name, with the day they are from. */
function scanWords(row: SignalRow | undefined, now: Date): string {
  if (!row) return 'not on the scan (Lyra holds no price, move or score for it)';
  const when = dayOfMove(row, now);
  const move = isKnown(row.priceChange1d) && when ? `price ${formatSignedPercent(row.priceChange1d)} ${when}` : "day's move not read";
  const penny = isPennyPrice(row.symbol, row.close) ? `, a share priced under US$${PENNY_UNDER_USD}` : '';
  const price = Number.isFinite(row.close) && row.close > 0 ? `${formatCurrency(row.close, 'USD')}${penny}, ` : '';
  return `${price}${move}, ${scorePhrase(row.score, row.scoreDelta)}, ${plainStatus(row.status)} (Lyra's scan${scanDay(row) ? `, ${scanDay(row)}` : ''})`;
}

/** What could go wrong: the written risks first, then what its own filings say. */
function riskLines(company: ThemeCompany, reads: LookupReads, all: boolean, raiseSaid: boolean): string[] {
  const risks = all ? company.risks : company.risks.slice(0, 2);
  const lines = [riskLine({ symbol: company.symbol, name: company.name, source: `Lyra's notes of ${RESEARCH_AS_OF}`, risk: `${risks.join('; ')}.` })];
  const figures = reads.accounts?.[company.symbol]?.figures;
  if (figures) {
    const failed = companyHealth(figures).checks.filter((check) => check.result === 'fail').map((check) => HEALTH_NAMES[check.id].toLowerCase());
    const shares = figures.sharesGrowth;
    if (failed.length) lines.push(`Also for ${company.symbol}: in its SEC accounts for the year to ${figures.periodEnd} it fails the check${failed.length === 1 ? '' : 's'} "${failed.join('", "')}".`);
    if (typeof shares === 'number' && shares > SHARES_UP_PCT) lines.push(`Also for ${company.symbol}: its share count rose ${shares.toFixed(1)}% in the year to ${figures.periodEnd} (SEC accounts), which makes each share a smaller part of it.`);
  } else if (all) {
    lines.push(`Also for ${company.symbol}: its health is not checked, because Lyra has no SEC accounts to hand for it here.`);
  }
  const raise = reads.filings?.rows.filter((filing) => filing.symbol === company.symbol).map(raiseWords).find(Boolean);
  if (raise && !raiseSaid) lines.push(`Also for ${company.symbol}: it ${raise}.`);
  return lines;
}

/** What a filing says about raising money, or null when it says nothing of it. Never that shares were sold when it does not say so. */
export function raiseWords(filing: Pick<KeptFilings['rows'][number], 'form' | 'filed' | 'covers'>): string | null {
  const from = `on ${filing.filed} (SEC EDGAR, form ${filing.form})`;
  if (filing.form === 'S-1' || filing.form === 'S-3') return `filed a registration statement ${from}, which allows shares or other securities to be sold and does not say any were`;
  if (filing.form !== '8-K') return null;
  if (/\bitem 3\.02\b/.test(filing.covers)) return `reported selling shares outside a public offering ${from}`;
  return /\bnew debt\b/.test(filing.covers) ? `reported taking on new debt ${from}` : null;
}

/** What Ask is given when the reads themselves broke, so the rule still goes with the question and nothing is answered from memory. */
export const LOOKUPS_UNREAD: Lookups = {
  text: "Lyra's stored records could not be read just now: what they hold for this question is unknown, not none.",
  read: [],
  failed: ["Lyra's stored records"],
};

export function buildLookups({ plan, data, reads, goalSaved, solo = false, now }: LookupInput): Lookups {
  const lines: string[] = [];
  const read = new Set<string>();
  const failed = new Set<string>();
  const companies = new Map(smallCompanies().map((company) => [company.symbol, company]));
  const rows = new Map(data.signals.filter((row) => !row.sample).map((row) => [row.symbol, row]));
  const risked = new Set<string>();
  const risk = (symbol: string, all = false) => {
    const company = companies.get(symbol);
    if (!company || risked.has(symbol)) return;
    risked.add(symbol);
    lines.push(...riskLines(company, reads, all, plan.topics.includes('raising') && !plan.named.length));
    read.add(`Lyra's written notes of ${RESEARCH_AS_OF}`);
  };
  const newsRead = reads.news?.source === 'live';
  const noNews = newsRead ? null : 'Stored headlines could not be read just now: news is unknown, not absent.';
  const wantsNews = plan.named.length > 0 || plan.topics.includes('news') || plan.topics.includes('standouts');
  if (wantsNews) (newsRead ? read : failed).add('Stored headlines');
  if (plan.named.length || plan.topics.some((topic) => topic === 'standouts' || topic === 'contracts')) {
    (reads.reasons ? read : failed).add('Stored contracts and insider purchases');
  }

  if (plan.named.length) {
    lines.push('THE SMALL COMPANY ASKED ABOUT (size as Lyra wrote it in ' + RESEARCH_AS_OF + '):');
    for (const symbol of plan.named) {
      const company = companies.get(symbol)!;
      const found = reads.reasons?.[symbol] ?? [];
      const headlines = headlinesFor(symbol, reads.news, now);
      lines.push(`- ${symbol} (${company.name}), ${company.sizeBucket}: ${scanWords(rows.get(symbol), now)}.`);
      for (const reason of found) lines.push(`- ${symbol}: ${reasonLine(reason)}.`);
      if (reads.reasons && !found.length) lines.push(`- ${symbol}: no US federal contract and no insider purchase came back from Lyra's stored records, which is not proof there is none.`);
      for (const headline of headlines.given) lines.push(`- ${symbol}: ${headline.line}`);
      if (newsRead && !headlines.given.length) {
        lines.push(headlines.leftOut
          ? `- ${symbol}: Lyra has no news report on it that it can give from the last ${NEWS_DAYS} days, which is not proof there was no news.`
          : `- ${symbol}: Lyra does not have a headline on it from the last ${NEWS_DAYS} days.`);
      }
      risk(symbol, true);
    }
    if (!reads.reasons) lines.push('Stored contracts and insider purchases could not be read just now: unknown, not absent.');
    if (noNews) lines.push(noNews);
    lines.push('Lyra does not record why a price moved.', 'Nothing here shows that one of these items moved it.');
  } else if (plan.topics.includes('news') && plan.penny) {
    lines.push('NEWS: the question does not say which company it means.');
  }

  if (plan.topics.includes('standouts')) {
    const all = [...companies.values()];
    const scanned = all.filter((company) => rows.has(company.symbol));
    const found = all
      .filter((company) => !plan.penny || isPennyPrice(company.symbol, rows.get(company.symbol)?.close))
      .map((company) => {
        const row = rows.get(company.symbol);
        const stored = reads.reasons?.[company.symbol] ?? [];
        const contract = stored.find((reason) => reason.kind === 'gov_award');
        const insider = stored.find((reason) => reason.kind === 'insider_buy');
        const headline = headlinesFor(company.symbol, reads.news, now).given[0];
        // A price is a reason only when the engine calls it a strong setup or its volume is well over usual.
        const priced = row && (isStrongSetup(row.status) || row.volumeRatio >= VOLUME_REASON_FROM) ? watchReasons(row, solo).map(({ long }) => long) : [];
        const why = [...(contract ? [reasonLine(contract)] : []), ...(insider ? [reasonLine(insider)] : []), ...(headline ? [headline.line] : []), ...(priced.length ? [`from its prices: ${priced.join('; ')}`] : [])];
        return { company, row, why, newest: [contract?.date, insider?.date, headline?.day].filter(Boolean).sort().at(-1) ?? '' };
      })
      .filter(({ why }) => why.length > 0)
      .sort((a, b) => b.why.length - a.why.length || b.newest.localeCompare(a.newest) || byScoreDesc({ score: a.row?.score ?? null }, { score: b.row?.score ?? null }) || a.company.symbol.localeCompare(b.company.symbol));
    lines.push(
      `SMALL COMPANIES THAT STAND OUT ${plan.penny ? `AND ARE PRICED UNDER US$${PENNY_UNDER_USD} ` : ''}(from the ${all.length} small companies in Lyra's notes, ${scanned.length} of them on the scan, never the whole market; most kinds of evidence first, not a ranking of what will rise):`,
    );
    for (const { company, row, why } of found.slice(0, MOST_NAMES)) {
      lines.push(`- ${company.symbol} (${company.name}): ${scanWords(row, now)}.`, ...why.map((reason) => `- Why ${company.symbol} is here: ${reason}.`));
      risk(company.symbol);
    }
    if (!found.length) lines.push(`Lyra does not have one to show today: no contract, insider purchase, news report it can give or price reason came back for any of them${plan.penny ? ' whose price is known' : ''}.`);
    if (!reads.reasons) lines.push('Stored contracts and insider purchases could not be read just now: this list may be short.');
    if (noNews) lines.push(noNews);
  }

  if (plan.topics.includes('contracts')) {
    if (reads.contracts?.status === 'ok') {
      read.add('Government contracts of the last seven days');
      lines.push(`NEW US FEDERAL CONTRACTS signed in the last seven days, largest first (USAspending, read ${isoDay(reads.contracts.contracts[0]!.readAt)}):`, reads.contracts.coverage, 'Lyra reads no Australian contracts.');
      for (const contract of reads.contracts.contracts.slice(0, MOST_CONTRACTS)) {
        const agency = sourceText(contract.agency, 110) ?? 'a US federal agency';
        const recipient = sourceText(contract.recipient, 110);
        if (!recipient) continue;
        const what = sourceText(contract.description, 220);
        lines.push(`- ${contract.awardedOn}: ${agency} to ${recipient}, ${usd(contract.amountUsd)} committed so far${what ? `, for: ${what}` : ''} (${contract.tickers.length ? `listed as ${contract.tickers.join(', ')}` : 'not matched to a listed company'}).`);
        contract.tickers.forEach((symbol) => risk(symbol));
      }
    } else {
      failed.add('Government contracts of the last seven days');
      lines.push('NEW US FEDERAL CONTRACTS: Lyra does not have this week\'s list: that is unknown, not none.');
    }
    const small = [...companies.keys()].flatMap((symbol) => (reads.reasons?.[symbol] ?? []).filter((reason) => reason.kind === 'gov_award'));
    if (small.length && !plan.named.length) {
      lines.push('CONTRACTS OF THE SMALL COMPANIES LYRA FOLLOWS, last four months, newest first:');
      for (const reason of small.sort((a, b) => b.date.localeCompare(a.date)).slice(0, MOST_NAMES)) {
        lines.push(`- ${reason.symbol}: ${reasonLine(reason)}.`);
        risk(reason.symbol);
      }
    }
  }

  if (plan.topics.includes('raising')) {
    if (reads.filings) {
      read.add('SEC filing lists of the last 30 days');
      const raising = reads.filings.rows.flatMap((filing) => {
        const words = raiseWords(filing);
        return words ? [{ symbol: filing.symbol, words }] : [];
      });
      lines.push(`COMPANIES THAT FILED ABOUT RAISING MONEY in the last 30 days (SEC filing lists of ${reads.filings.read} of the ${reads.filings.of} companies Lyra scans, read ${isoDay(reads.filings.readAt)} or later):`);
      for (const { symbol, words } of raising.slice(0, MOST_FILINGS)) {
        lines.push(`- ${symbol} ${words}.`);
        risk(symbol);
      }
      if (!raising.length) lines.push('None of those lists has one.');
    } else {
      failed.add('SEC filing lists');
      lines.push('COMPANIES RAISING MONEY: Lyra does not have the SEC filing lists to hand just now: that is unknown, not none.');
    }
    lines.push('Lyra does not hold the prospectuses that price a sale, automatic shelf filings, private rounds or raisings on the ASX.');
  }

  if (plan.topics.includes('record')) {
    const history = reads.history ?? {};
    const known = Object.values(history).some((entry) => entry.state === 'counted' || entry.state === 'none');
    (known ? read : failed).add("Lyra's record of past setups");
    lines.push("HOW PAST SETUPS TURNED OUT (Lyra's own record of every stock it scans, each stock counted once in four weeks):");
    for (const [status, label] of [['strong_setup', 'Strong setups'], ['watchlist_setup', 'Watchlist setups']] as const) {
      const entry = history[status] ?? { state: 'unread' as const };
      const newest = entry.state === 'counted' && entry.newest ? `, newest counted from ${entry.newest.slice(0, 10)}` : '';
      lines.push(`- ${label}: ${historyWords(entry)}${newest}.`);
    }
    lines.push('Lyra does not have a count for small companies alone, or for ideas chosen for a contract, a headline or a filing.', 'A past count is not a forecast.');
  }

  if (plan.topics.includes('goal')) {
    const chosen = reads.idea;
    if (!goalSaved) {
      lines.push('GOAL: Lyra sees no saved goal for this reader and has no idea to show for one (a goal can be set on Home).');
    } else if (!chosen || chosen.state === 'failed') {
      failed.add("Today's idea");
      lines.push("GOAL: today's idea could not be read just now: that is unknown, not none.");
    } else if (chosen.state === 'weekend') {
      lines.push('GOAL: Lyra shows no new idea at the weekend and looks again on Monday.');
    } else if (chosen.state === 'none') {
      read.add("Today's idea");
      const { lookedAt, unchecked, pricesOn } = chosen;
      lines.push(`GOAL: Lyra does not have a new idea to show for today${pricesOn ? ` (${lookedAt} companies checked on prices from ${pricesOn}${unchecked > 0 ? `, ${unchecked} more could not be checked` : ''})` : ''}.`);
    } else {
      const { idea } = chosen;
      const { symbol, record } = idea;
      read.add("Today's idea");
      lines.push(
        "TODAY'S IDEA (the one Home's goal card shows, chosen by Lyra's code from the scan and SEC filings, not for this goal):",
        `- ${symbol} (${idea.company}): ${scanWords(rows.get(symbol), now)}.`,
        ...(idea.reasons.length ? [`- Why ${symbol} is here: ${idea.reasons.join('; ')}.`] : []),
        ...(record ? [`- ${record.rose} of ${record.of} setups like this rose after costs in ${record.days} trading days.`, `- ${LIMIT_WORDS[record.mark]}.`] : []),
        `- What could go wrong with ${symbol}: ${[...idea.risks, ...idea.cautions].join('; ')}.`,
        `- Sources: ${idea.sources.map(ideaSource).join('; ')}.`,
      );
      risk(symbol);
      lines.push('Nothing here says it suits the goal or will reach it.');
    }
  }

  return { text: lines.join('\n'), read: [...read], failed: [...failed] };
}
