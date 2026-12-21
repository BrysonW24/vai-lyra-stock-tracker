/**
 * Small-Cap Lifecycle + Backing engine - the flagship "find them early, backed, and traceable"
 * layer on top of World Radar.
 *
 * The thesis (founder's): the way to catch an emerging-market winner early is to find a small/micro
 * cap that is (a) still early in its theme's maturity arc, (b) already backed by GOVERNMENT money
 * and/or BIG-TECH capital, and (c) sitting on a real supply-chain bottleneck with evidence on
 * record - not just narrative. This module composes the existing deterministic data (theme-companies,
 * capital-events, gov-awards, smart-money, 13F investors, the momentum scanner) into:
 *
 *   1. a LIFECYCLE STAGE per company (concept -> funded -> contracted -> scaling -> crowded),
 *   2. a BACKING profile (government / big-tech / smart-money, with the named backers), and
 *   3. an EMERGENCE score that ranks "early AND backed AND real" ahead of "obvious and crowded".
 *
 * Every number here is deterministic. AI never sets a stage or a score - it can only explain one.
 * Research only: nothing here is a buy/sell call.
 */
import {
  getSmallCapCompanies,
  getTheme,
  getNode,
  scoreCompany,
  CAPITAL_EVENTS,
  quarterEnded,
  type StoredFundMove,
  type ThemeCompany,
  type CapitalEvent,
} from '@/lib/world-radar';
import { GOV_AWARDS, GOV_AWARDS_SAMPLE } from '@/lib/gov-awards';
import { SMART_MONEY, SMART_MONEY_IS_SAMPLE } from '@/lib/smart-money';

const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

/** The emergence arc, earliest first. A name should move left-to-right as its thesis proves out. */
export type LifecycleStage = 'concept' | 'funded' | 'contracted' | 'scaling' | 'crowded';

export const LIFECYCLE_ORDER: LifecycleStage[] = ['concept', 'funded', 'contracted', 'scaling', 'crowded'];

export const LIFECYCLE_LABEL: Record<LifecycleStage, string> = {
  concept: 'Concept',
  funded: 'Funded',
  contracted: 'Contracted',
  scaling: 'Scaling',
  crowded: 'Crowded',
};

export const LIFECYCLE_BLURB: Record<LifecycleStage, string> = {
  concept: 'Early narrative, little hard evidence yet, no disclosed backing. Highest risk, highest optionality.',
  funded: 'Backed by government or big-tech capital, but revenue evidence is still thin. The bet is on execution.',
  contracted: 'Real contracts, awards or capacity on record. The thesis has left the slide deck.',
  scaling: 'Evidence plus a turning technical - the market is starting to re-rate it.',
  crowded: 'High evidence but the trade is obvious and crowded. Less edge left to capture.',
};

export type BackerKind = 'government' | 'big-tech' | 'smart-money';

export interface BackingSource {
  kind: BackerKind;
  /** Who is backing it (agency, hyperscaler, or fund). */
  name: string;
  /** The plain-English catalyst / what the money is for. */
  detail: string;
  /** ISO date when known. */
  date?: string;
  /**
   * From the example award or smart-money rows, which nobody has checked against a source. Absent on
   * the written research and on stored filings. A screen must never show one as disclosed backing.
   */
  example?: true;
}

export interface BackingProfile {
  government: boolean;
  bigTech: boolean;
  smartMoney: boolean;
  /** The newest quarter (period end) of the stored filings behind smartMoney. Absent when there is none. */
  smartMoneyPeriod?: string;
  /** Funds whose stored filing shows the position held or unchanged-as-far-as-known. Mentioned, never scored. */
  heldBy?: Array<{ fund: string; periodEnd: string }>;
  /** Count of distinct backing kinds present (0-3). */
  strength: number;
  sources: BackingSource[];
}

export interface EmergenceBreakdown {
  /** How early in the arc (earlier = higher). */
  earliness: number;
  /** Backing strength contribution. */
  backing: number;
  /** Evidence on record. */
  evidence: number;
  /** Supply-chain bottleneck exposure. */
  bottleneck: number;
  /** Momentum turning (from the scanner). */
  momentum: number;
  /** Combined hype/dilution/crowding drag (already subtracted). */
  riskPenalty: number;
  total: number;
}

export type UpsideTier = 'lottery' | 'asymmetric' | 'balanced' | 'limited';

/**
 * A deterministic estimate of the ASYMMETRY the founder's thesis is chasing - how much a name could
 * re-rate if the early+backed+bottleneck thesis plays out, versus how far it could fall if it does
 * not. This turns the engine's factor scores into a magnitude, so "high upside" is a number the user
 * can weigh, not just a vibe. It is a MODEL ESTIMATE of asymmetry from disclosed factors - NOT a
 * price target, forecast, or claim about actual returns. Every field is deterministic.
 */
export interface UpsideEstimate {
  /** Bear/base/bull re-rate multiples of the current price (0.4 = -60%, 3.0 = +200%). */
  bearMultiple: number;
  baseMultiple: number;
  bullMultiple: number;
  /** Base-case implied upside %, = (baseMultiple - 1) * 100. */
  impliedUpsidePct: number;
  /** Deterministic downside risk %, = (1 - bearMultiple) * 100. */
  downsideRiskPct: number;
  /** impliedUpside / downsideRisk. Above ~2 is a favourable payoff shape. */
  asymmetryRatio: number;
  tier: UpsideTier;
}

export interface LifecycleCandidate {
  symbol: string;
  name: string;
  theme: string;
  themeName: string;
  themeEmoji: string;
  sizeBucket: ThemeCompany['sizeBucket'];
  stage: LifecycleStage;
  backing: BackingProfile;
  emergence: EmergenceBreakdown;
  /** Deterministic model estimate of the upside/downside asymmetry. */
  upside: UpsideEstimate;
  /** The deterministic World Radar opportunity total, for cross-reference. */
  opportunityTotal: number;
  whyItMatters: string;
  evidenceSummary: string;
  /** One-line, deterministic "why it's on the shortlist now". */
  whyNow: string;
  risks: string[];
}

const HYPERSCALER_ACTORS = /meta|microsoft|amazon|google|alphabet|oracle|nvidia|openai|anthropic|apple|tesla|xai|verizon|at&t|at & t/i;
const GOVERNMENT_ACTORS =
  /\bnasa\b|department of defense|\bdod\b|department of energy|\bdoe\b|\bdarpa\b|space development agency|space force|\bus army\b|\bus navy\b|air force|department of commerce|\bchips\b|\barpa\b|national reconnaissance|\bnro\b|arena|austender|grantconnect|government|ministry|defence/i;

/**
 * How many small companies have a government body named in a dated event of the written research. The
 * example award and smart-money rows that `backingFor` also reads are not counted: they are samples.
 */
export function governmentBackedCount(events: CapitalEvent[] = CAPITAL_EVENTS): number {
  const named = new Set(events.filter((event) => event.symbol && GOVERNMENT_ACTORS.test(event.actor)).map((event) => event.symbol!.toUpperCase()));
  return getSmallCapCompanies().filter((company) => named.has(company.symbol.toUpperCase())).length;
}

/**
 * Build the backing profile for a symbol from every independent evidence source, so no backing
 * signal is left dangling:
 *   - government: a gov award naming the ticker, a smart-money row with a government backer, OR a
 *                 capital event whose ACTOR is a government body (NASA, DoD, DoE, SDA, Army, ...)
 *   - big-tech:   a smart-money big-tech/big-ai backer, or a capital event whose actor is a
 *                 hyperscaler / strategic big-tech (incl. telecom anchors like Verizon/AT&T)
 *   - smart-money: a tracked 13F investor holding the name (a new/increase/hold counts as conviction)
 * Capital events with a government actor connect here as GOVERNMENT backing - the single most
 * important "early + backed" signal the flagship exists to surface.
 */
// The mark goes when the live feed replaces the example rows and its flag is turned off.
const AWARD_EXAMPLE: Pick<BackingSource, 'example'> = GOV_AWARDS_SAMPLE ? { example: true } : {};
const SMART_MONEY_EXAMPLE: Pick<BackingSource, 'example'> = SMART_MONEY_IS_SAMPLE ? { example: true } : {};

/** Which rows count as backing. */
export interface BackingOptions {
  /**
   * Count the example award and smart-money rows. On unless turned off, so every score, stage and order a
   * page shows stays as it is. Off for a reader that must never state an example as fact.
   */
  examples?: boolean;
}

/** Real backing only: the written research and stored filings, never an example row. Ask Lyra's small company list and the Several signals chip read this. */
export const REAL_BACKING_ONLY: BackingOptions = { examples: false };

export function backingFor(symbol: string, events: CapitalEvent[] = CAPITAL_EVENTS, fundMoves: StoredFundMove[] = [], options: BackingOptions = {}): BackingProfile {
  const sym = symbol.toUpperCase();
  const sources: BackingSource[] = [];

  for (const award of GOV_AWARDS) {
    if (award.tickers.map((t) => t.toUpperCase()).includes(sym)) {
      sources.push({ kind: 'government', name: `${award.agency}`, detail: award.summary, date: award.date, ...AWARD_EXAMPLE });
    }
  }

  for (const sm of SMART_MONEY) {
    if (sm.ticker.toUpperCase() !== sym) continue;
    if (sm.backer === 'government') {
      sources.push({ kind: 'government', name: sm.backerName, detail: sm.catalyst, date: sm.date, ...SMART_MONEY_EXAMPLE });
    } else {
      // 'big-tech' | 'big-ai'
      sources.push({ kind: 'big-tech', name: sm.backerName, detail: sm.catalyst, date: sm.date, ...SMART_MONEY_EXAMPLE });
    }
  }

  for (const ev of events) {
    if (ev.symbol?.toUpperCase() !== sym) continue;
    if (GOVERNMENT_ACTORS.test(ev.actor)) {
      sources.push({ kind: 'government', name: ev.actor, detail: ev.summary, date: ev.date });
    } else if (HYPERSCALER_ACTORS.test(ev.actor)) {
      sources.push({ kind: 'big-tech', name: ev.actor, detail: ev.summary, date: ev.date });
    }
  }

  // Funds count only from a stored SEC filing, and only a NEW or LARGER position earns points. A position that is
  // only held (or reported with no earlier quarter to compare) is mentioned, never scored.
  const heldBy: Array<{ fund: string; periodEnd: string }> = [];
  for (const move of fundMoves) {
    if (move.symbol.toUpperCase() !== sym) continue;
    if (move.action === 'hold' || move.action === 'listed') {
      heldBy.push({ fund: move.fund, periodEnd: move.periodEnd });
      continue;
    }
    if (move.action !== 'new' && move.action !== 'increase') continue;
    const against = move.comparedWith ? `, compared with ${quarterEnded(move.comparedWith)}` : ', since its previous filing';
    sources.push({
      kind: 'smart-money',
      name: move.fund,
      detail: `${move.firm} reported ${move.action === 'new' ? 'a new position' : 'a larger position'} in its ${move.form} for ${quarterEnded(move.periodEnd)}${against}`,
      date: move.filingDate,
    });
  }

  // An example row counts unless the reader asked for real backing only.
  const counted = options.examples === false ? sources.filter((s) => !s.example) : sources;
  const government = counted.some((s) => s.kind === 'government');
  const bigTech = counted.some((s) => s.kind === 'big-tech');
  const smartMoney = counted.some((s) => s.kind === 'smart-money');
  const quarters = fundMoves
    .filter((m) => m.symbol.toUpperCase() === sym && (m.action === 'new' || m.action === 'increase'))
    .map((m) => m.periodEnd)
    .sort();

  return {
    government,
    bigTech,
    smartMoney,
    ...(smartMoney && quarters.length ? { smartMoneyPeriod: quarters[quarters.length - 1] } : {}),
    ...(heldBy.length ? { heldBy } : {}),
    strength: Number(government) + Number(bigTech) + Number(smartMoney),
    // De-dupe by (kind,name) so one backer named twice is one source; cap the list.
    sources: dedupeSources(counted).slice(0, 6),
  };
}

function dedupeSources(sources: BackingSource[]): BackingSource[] {
  const seen = new Map<string, number>();
  const out: BackingSource[] = [];
  for (const s of sources) {
    const key = `${s.kind}:${s.name}`;
    const at = seen.get(key);
    if (at === undefined) {
      seen.set(key, out.length);
      out.push(s);
      continue;
    }
    // The same backer in an example row and in the research is the research's.
    if (out[at]?.example && !s.example) out[at] = s;
  }
  return out;
}

/**
 * Deterministic lifecycle stage. The order of checks is the arc read backwards: a name only earns a
 * later stage if the earlier gates are cleared. `momentum` is the scanner's 0-100 score (neutral 50
 * when uncovered), `isBeneficiary` means it appears as a capital-event beneficiary.
 */
export function stageFor(company: ThemeCompany, backing: BackingProfile, momentum: number): LifecycleStage {
  const evidence = company.evidence;
  const crowding = company.crowding;

  // Crowded: the thesis is proven but the trade is obvious - evidence high AND crowding high.
  if (evidence >= 60 && crowding >= 70) return 'crowded';
  // Scaling: strong evidence and the technical is turning up.
  if (evidence >= 60 && momentum >= 60) return 'scaling';
  // Contracted: real evidence on record (contracts/awards/capacity), regardless of price yet.
  if (evidence >= 55) return 'contracted';
  // Funded: not much revenue evidence yet, but real money (gov or big-tech) is behind it.
  if (backing.government || backing.bigTech) return 'funded';
  // Otherwise it is still a concept.
  return 'concept';
}

const STAGE_EARLINESS: Record<LifecycleStage, number> = {
  concept: 90,
  funded: 80,
  contracted: 60,
  scaling: 40,
  crowded: 15,
};

/**
 * Emergence score - the NARROW-SCOPE ranking that powers the shortlist. Unlike the generic
 * opportunity score, this deliberately rewards EARLY + BACKED + REAL and punishes crowding hard, so
 * the names that float up are the ones the founder actually wants: early movers with government /
 * big-tech money on a genuine bottleneck, not the obvious mega-cap trade.
 */
export function emergenceFor(
  company: ThemeCompany,
  backing: BackingProfile,
  stage: LifecycleStage,
  momentum: number,
): EmergenceBreakdown {
  const theme = getTheme(company.theme);
  const nodes = company.nodes.map(getNode).filter((n): n is NonNullable<ReturnType<typeof getNode>> => Boolean(n));
  const bottleneck = clamp(nodes.length ? Math.max(...nodes.map((n) => n.bottleneck)) : 30);

  const earliness = STAGE_EARLINESS[stage];
  // Backing: each kind is worth up to ~33, weighted by the theme's own policy support for the gov leg.
  const backingScore = clamp(
    (backing.government ? 30 + (theme?.policySupport ?? 50) * 0.1 : 0) +
      (backing.bigTech ? 34 : 0) +
      (backing.smartMoney ? 26 : 0),
  );
  const evidence = clamp(company.evidence);
  const mom = clamp(momentum);
  const riskPenalty = clamp((company.crowding + company.hypeRisk + company.dilutionRisk) / 3) * 0.3;

  const total = clamp(
    earliness * 0.18 +
      backingScore * 0.28 +
      evidence * 0.2 +
      bottleneck * 0.16 +
      mom * 0.08 +
      (theme?.smallCapOpportunity ?? 50) * 0.1 -
      riskPenalty,
  );

  return {
    earliness,
    backing: backingScore,
    evidence,
    bottleneck,
    momentum: mom,
    riskPenalty: Math.round(riskPenalty),
    total,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// How much re-rate the base/bull cases can imply at full conviction, and how deep the bear can cut.
const MAX_BASE_UPLIFT = 2.5; // base case up to +250% (baseMultiple 3.5) at max upside potential
const MAX_BULL_UPLIFT = 6; // bull case up to +600% (bullMultiple 7.0)
const MAX_DRAWDOWN = 0.85; // bear case down to -85% at max downside (a concept can approach a wipeout)

/**
 * Quantify the upside/downside asymmetry from the engine's own factor scores. Deterministic and
 * bounded. Upside potential rewards being EARLY (optionality), sitting on a real BOTTLENECK
 * (defensibility), being BACKED (a credible path), and a high theme small-cap opportunity. Downside
 * risk rises with dilution, hype and crowding, and with being unbacked/unproven (concept with no
 * money behind it can round-trip to nothing). The result is a model estimate of shape, not a target.
 */
export function computeUpside(
  company: ThemeCompany,
  backing: BackingProfile,
  stage: LifecycleStage,
  emergence: EmergenceBreakdown,
): UpsideEstimate {
  const theme = getTheme(company.theme);
  const smallCapOpp = theme?.smallCapOpportunity ?? 50;

  // Upside potential 0-100: earliness (optionality) + bottleneck (defensible re-rate) + backing
  // (credible path to it) + theme headroom. A crowded, obvious name has little re-rate left.
  const upsidePotential = clamp(
    emergence.earliness * 0.3 + emergence.bottleneck * 0.25 + emergence.backing * 0.2 + smallCapOpp * 0.25,
  );

  // Downside risk 0-100: dilution + hype + crowding, plus an unbacked/unproven penalty (a concept
  // with no money behind it has the furthest to fall).
  const unprovenPenalty = (stage === 'concept' ? 25 : stage === 'funded' ? 12 : 0) + (backing.strength === 0 ? 20 : 0);
  const downsideRisk = clamp((company.dilutionRisk + company.hypeRisk + company.crowding) / 3 + unprovenPenalty);

  const baseMultiple = round2(1 + (upsidePotential / 100) * MAX_BASE_UPLIFT);
  const bullMultiple = round2(1 + (upsidePotential / 100) * MAX_BULL_UPLIFT);
  const bearMultiple = round2(Math.max(0.1, 1 - (downsideRisk / 100) * MAX_DRAWDOWN));

  const impliedUpsidePct = round2((baseMultiple - 1) * 100);
  const downsideRiskPct = round2((1 - bearMultiple) * 100);
  const asymmetryRatio = round2(impliedUpsidePct / Math.max(downsideRiskPct, 1));

  // Tier: a concept with big upside AND big downside is a lottery ticket; a strong ratio with a
  // survivable bear is asymmetric; otherwise balanced or limited.
  let tier: UpsideTier;
  if ((stage === 'concept' || backing.strength === 0) && impliedUpsidePct >= 120 && downsideRiskPct >= 50) tier = 'lottery';
  else if (asymmetryRatio >= 2.5) tier = 'asymmetric';
  else if (asymmetryRatio >= 1.2) tier = 'balanced';
  else tier = 'limited';

  return { bearMultiple, baseMultiple, bullMultiple, impliedUpsidePct, downsideRiskPct, asymmetryRatio, tier };
}

/** Deterministic one-liner explaining why a name is on the shortlist right now. */
function whyNowFor(company: ThemeCompany, backing: BackingProfile, stage: LifecycleStage): string {
  const parts: string[] = [];
  const backers: string[] = [];
  if (backing.government) backers.push('government');
  if (backing.bigTech) backers.push('big-tech');
  if (backing.smartMoney) backers.push(`a tracked fund (${backing.smartMoneyPeriod ? quarterEnded(backing.smartMoneyPeriod) : 'its latest filing'})`);
  if (backers.length) parts.push(`backed by ${joinList(backers)}`);
  if (stage === 'concept' || stage === 'funded') parts.push('still early in its theme arc');
  if (company.evidence >= 55) parts.push('with real evidence on record');
  const theme = getTheme(company.theme);
  const nodes = company.nodes.map(getNode).filter(Boolean);
  const topBottleneck = nodes.reduce((best, n) => (n && (!best || n.bottleneck > best.bottleneck) ? n : best), nodes[0]);
  if (topBottleneck && topBottleneck.bottleneck >= 60) parts.push(`sits on the ${topBottleneck.name.toLowerCase()} bottleneck`);
  const lead = parts.length ? parts.join(', ') : 'early exposure to the theme';
  return `${company.name} - ${lead}${theme ? ` in ${theme.name}` : ''}.`;
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/**
 * Build the full lifecycle candidate set: every small/micro cap, staged, backing-profiled and
 * emergence-scored, ranked by emergence (highest first). `momentumBySymbol` joins the scanner.
 */
export function buildLifecycleCandidates(momentumBySymbol: Record<string, number> = {}, fundMoves: StoredFundMove[] = [], options: BackingOptions = {}): LifecycleCandidate[] {
  return getSmallCapCompanies()
    .map((company) => {
      const momentum = momentumBySymbol[company.symbol] ?? 50;
      const backing = backingFor(company.symbol, CAPITAL_EVENTS, fundMoves, options);
      const stage = stageFor(company, backing, momentum);
      const emergence = emergenceFor(company, backing, stage, momentum);
      const upside = computeUpside(company, backing, stage, emergence);
      const opportunity = scoreCompany(company, momentumBySymbol[company.symbol]);
      const theme = getTheme(company.theme);
      return {
        symbol: company.symbol,
        name: company.name,
        theme: company.theme,
        themeName: theme?.name ?? company.theme,
        themeEmoji: theme?.emoji ?? '',
        sizeBucket: company.sizeBucket,
        stage,
        backing,
        emergence,
        upside,
        opportunityTotal: opportunity.total,
        whyItMatters: company.whyItMatters,
        evidenceSummary: company.evidenceSummary,
        whyNow: whyNowFor(company, backing, stage),
        risks: company.risks,
      };
    })
    .sort((a, b) => b.emergence.total - a.emergence.total);
}

/**
 * The narrow curated shortlist - the "select, watch, invest" list. Defaults to names that are
 * EARLY (concept/funded/contracted) AND have at least one real backer, ranked by emergence. This is
 * the deliberately-tight scope the founder asked for: not a screener dump, a watchlist.
 */
export function buildEmergenceShortlist(
  momentumBySymbol: Record<string, number> = {},
  limit = 8,
  fundMoves: StoredFundMove[] = [],
  options: BackingOptions = {},
): LifecycleCandidate[] {
  const all = buildLifecycleCandidates(momentumBySymbol, fundMoves, options);
  const early: LifecycleStage[] = ['concept', 'funded', 'contracted', 'scaling'];
  const shortlist = all.filter((c) => early.includes(c.stage) && c.backing.strength >= 1);
  // If backing data is too sparse to fill the list, fall back to the top emergence names so the
  // surface is never empty - but prefer the backed+early set.
  const pool = shortlist.length >= 3 ? shortlist : all;
  return pool.slice(0, limit);
}

/** Count of candidates in each lifecycle stage - powers the arc header. */
export function stageDistribution(candidates: LifecycleCandidate[]): Record<LifecycleStage, number> {
  const dist: Record<LifecycleStage, number> = { concept: 0, funded: 0, contracted: 0, scaling: 0, crowded: 0 };
  for (const c of candidates) dist[c.stage] += 1;
  return dist;
}
