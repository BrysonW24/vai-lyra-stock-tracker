/**
 * Portfolio Actions - the deterministic "what does my money need from me RIGHT NOW" engine.
 *
 * This is the action-first, downside-aware core of the goal cockpit. It reads the engine's existing
 * per-holding risk reads (riskState, unrealised P/L, score momentum, weight) and turns them into a
 * short, ranked list of concrete moves - weighted so that PROTECTING capital (exits, cut-losses,
 * risk-downs, concentration) always outranks chasing new upside. Exits and downside are first-class,
 * not an afterthought: a broken thesis or a position through its loss line is the loudest item.
 *
 * Pure and deterministic, and it never invents a number. Every card has two forms. The default says
 * only what was measured (risk state, move, score, the line it crossed). The direct form, which says
 * what to do, is for the founder's own account (`directCallsAllowed` in ai/recommend/levels) and is
 * never given to Solo. Thresholds tune with risk comfort.
 */
import { lossMark, lossMarkFrom, lossRead } from '@/lib/loss-mark';
import { NO_COST, hasCost, isPriced, onePerName } from '@/lib/portfolio-totals';
import type { ActionState, PortfolioHolding } from '@/types/scanner';
import { FIRST_SCAN, isKnown, NO_SCORE_YET, SCORE_UNTESTED } from '@/lib/score-words';
import { oneNameLimit } from '@/lib/size-limit';

export type PortfolioActionKind =
  | 'exit_invalidated'
  | 'cut_loss'
  | 'reduce_risk'
  | 'take_profit'
  | 'trim_concentration'
  | 'add_opportunity'
  | 'deploy_cash'
  | 'goal_behind'
  | 'all_clear';

/** Urgency drives ordering and colour. exit/urgent = protect capital; opportunity/info = grow it. */
export type ActionUrgency = 'exit' | 'urgent' | 'opportunity' | 'info';

export interface PortfolioAction {
  id: string;
  kind: PortfolioActionKind;
  urgency: ActionUrgency;
  /** Higher = surfaced first. */
  priority: number;
  symbol?: string;
  /** What was measured; imperative only in the direct form. */
  title: string;
  /** The plain-English, number-grounded reason - what the engine sees. */
  detail: string;
  /** Optional deep link (ticker detail, plan, portfolio). */
  href?: string;
}

export interface RiskThresholds {
  /** unrealised % at or below which a loser is flagged to cut. */
  cutLossPct: number;
  /** unrealised % at or above which an extended winner is flagged to bank some. */
  takeProfitPct: number;
  /** single-position weight % above which concentration is flagged. */
  maxPositionPct: number;
  /** idle-cash % of equity above which "put it to work" surfaces. */
  idleCashPct: number;
}

/** Loss tolerance widens with risk appetite; profit-taking triggers later for aggressive users. */
export function thresholdsForRisk(riskComfort?: string | null, maxPositionPct?: number | null): RiskThresholds {
  const r = (riskComfort ?? '').toLowerCase();
  const conservative = r.includes('conservative') || r.includes('low');
  const aggressive = r.includes('aggressive') || r.includes('high');
  return {
    cutLossPct: lossMark(riskComfort),
    takeProfitPct: conservative ? 12 : aggressive ? 25 : 18,
    maxPositionPct: oneNameLimit(maxPositionPct).pct,
    idleCashPct: 25,
  };
}

export interface PortfolioActionsInput {
  holdings: PortfolioHolding[];
  cashAvailable?: number | null;
  equity?: number | null;
  riskComfort?: string | null;
  maxPositionPct?: number | null;
  /** True when the goal pace is behind - surfaces a (gentle) contribution nudge. */
  goalBehind?: boolean;
  /** Say what to do. Only ever from `directCallsAllowed`; left out, cards state facts. */
  direct?: boolean;
}

/** A holding's risk state as a reading, with no instruction in it. */
export const RISK_READ: Record<PortfolioHolding['riskState'], string> = {
  invalidated: 'Setup broken',
  elevated_risk: 'Risk raised',
  overextended: 'Extended',
  opportunity: 'Setup open',
  watch: 'Watch zone',
  neutral: 'No flag',
  low_risk: 'Low risk',
};

/**
 * The engine's state on a name. Without `direct`, each reads as what was measured: "buy review" is a
 * buy prompt (row 609, V9-S039), "do not add" and "hold" read as steps to take, and a stored
 * `trim_review` or `sell_review` (the engine writes neither) as an order.
 */
const STATE_FACT: Partial<Record<ActionState, string>> = {
  buy_review: 'setup open',
  do_not_add: 'weakening',
  hold: 'no signal',
  trim_review: 'extended',
  sell_review: 'setup broken',
};

export function stateLabel(state: ActionState, direct = false): string {
  return (direct ? undefined : STATE_FACT[state]) ?? state.replaceAll('_', ' ');
}

const pct = (n: number) => `${n >= 0 ? '+' : ''}${Math.round(n * 10) / 10}%`;

type Words = Pick<PortfolioAction, 'title' | 'detail'>;

/** The only name held (however many lots), so its weight is the whole book and says nothing about spread. */
function isWholeBook(h: PortfolioHolding, holdings: PortfolioHolding[]): boolean {
  return holdings.every((other) => other.symbol === h.symbol) && holdings.reduce((sum, other) => sum + other.portfolioWeight, 0) >= 99.5;
}

/** "Score 62 (-8)." - nothing for a name Lyra does not score. */
function scoreRead(h: PortfolioHolding): string {
  if (h.scanned === false) return `Lyra does not score ${h.symbol}.`;
  if (!isKnown(h.signalScore)) return `${h.symbol} has ${NO_SCORE_YET}.`;
  // A first scan says so; a real 0 change says nothing, as before.
  // Nor does a change left out because it is on other prices than the score.
  const delta = h.changeLeftOut ? '' : !isKnown(h.scoreDelta) ? ` (${FIRST_SCAN})` : h.scoreDelta ? ` (${h.scoreDelta > 0 ? '+' : ''}${h.scoreDelta})` : '';
  return `Score ${h.signalScore}${delta}.`;
}

/**
 * Rank the moves your portfolio needs. Protect-capital items (exit, cut, reduce, trim) are scored
 * above grow-capital items (take profit is a protect-the-gain hybrid, ranked high). Returns at most
 * `limit`; when nothing needs action it returns a single reassuring all-clear.
 */
export function computePortfolioActions(input: PortfolioActionsInput, limit = 6): PortfolioAction[] {
  // A share bought more than once is one position: judged lot by lot, two halves of it pass a limit the whole is over.
  const holdings = onePerName(input.holdings ?? []);
  const t = thresholdsForRisk(input.riskComfort, input.maxPositionPct);
  const actions: PortfolioAction[] = [];
  const words = (fact: Words, call: Words): Words => (input.direct ? call : fact);
  const lineOwner = input.riskComfort ? 'for your risk setting' : "by Lyra's default";
  const capLine =
    oneNameLimit(input.maxPositionPct).own ? `the ${t.maxPositionPct}% single-position cap you set` : `Lyra's default ${t.maxPositionPct}% single-position mark`;

  // A pre-split holding is valued in old shares until its splits are read, which moves every weight
  // and cash share beside it. No such notice is drawn from a book with one in it.
  const unchecked = holdings.filter((h) => h.splitCheck && isPriced(h));

  for (const h of holdings) {
    const sym = h.symbol;
    const href = `/tickers/${sym}`;
    // NaN when no cost is saved (or no price): then no figure appears anywhere on the card.
    const known = Number.isFinite(h.unrealisedPnlPercent) && !h.splitCheck;
    const move = known ? pct(h.unrealisedPnlPercent) : '';
    const gap = !hasCost(h) ? NO_COST : h.splitCheck === 'pending' ? 'Checking share splits' : h.splitCheck ? 'Share splits could not be read' : 'Not priced';
    const moveLine = known ? `Move on what you paid: ${move}.` : `${gap}.`;

    // 1. Thesis broken - the loudest signal. The reason you were in it no longer holds.
    if (h.riskState === 'invalidated') {
      actions.push({
        id: `exit-${sym}`,
        kind: 'exit_invalidated',
        urgency: 'exit',
        priority: 100 + (known ? Math.abs(h.unrealisedPnlPercent) : 0),
        symbol: sym,
        ...words(
          { title: `${sym}: the setup has broken`, detail: `Lyra's signal on ${sym} is invalidated. ${moveLine} ${scoreRead(h)}` },
          {
            title: `Exit plan on ${sym}: the setup has broken`,
            detail: `The signal that put ${sym} in your book is invalidated (${move || gap}, ${isKnown(h.signalScore) ? `score ${h.signalScore}` : NO_SCORE_YET}). This is the classic "get out, the reason is gone" moment - review closing it at your broker before it costs more.`,
          },
        ),
        href,
      });
      continue;
    }

    // 2. Through the loss line - a poor performer past where a stop would sit.
    const loss = lossRead(h, input.riskComfort);
    if (loss?.past) {
      const fall = pct(loss.pct);
      actions.push({
        id: `cut-${sym}`,
        kind: 'cut_loss',
        urgency: 'urgent',
        priority: 80 + Math.abs(loss.pct),
        symbol: sym,
        ...words(
          { title: `${sym} is ${fall}, past the ${loss.mark}% loss line`, detail: `The line is ${loss.mark}% ${lossMarkFrom(input.riskComfort)}. ${scoreRead(h)}` },
          {
            title: `${sym} is ${fall} - past your loss line`,
            detail: `${sym} is down beyond the ${loss.mark}% line ${lossMarkFrom(input.riskComfort)}. Decide now, before it decides for you: exit, or where exactly is your stop? A small loss taken on plan beats a large one taken on hope.`,
          },
        ),
        href,
      });
      continue;
    }

    // 3. Risk rising on a position you still hold - trim or tighten.
    if (h.riskState === 'elevated_risk') {
      actions.push({
        id: `risk-${sym}`,
        kind: 'reduce_risk',
        urgency: 'urgent',
        priority: 70 + Math.max(0, -(h.scoreDelta ?? 0)),
        symbol: sym,
        ...words(
          { title: `Risk has risen on ${sym}`, detail: `Risk state: elevated. ${moveLine} ${scoreRead(h)}` },
          {
            title: `Risk rising on ${sym} - tighten or trim`,
            detail: `The engine has ${sym} at elevated risk (${move || gap}, ${isKnown(h.signalScore) ? `score ${h.signalScore}` : NO_SCORE_YET}${h.scoreDelta ? `, ${h.scoreDelta > 0 ? '+' : ''}${h.scoreDelta}` : ''}). Consider trimming back to a size you are comfortable holding through a shake-out, or tightening your exit.`,
          },
        ),
        href,
      });
      continue;
    }

    // 4. Extended winner - protect the gain by banking some.
    if (h.riskState === 'overextended' || (known && h.unrealisedPnlPercent >= t.takeProfitPct)) {
      actions.push({
        id: `tp-${sym}`,
        kind: 'take_profit',
        urgency: 'opportunity',
        priority: 55 + (known ? Math.min(30, h.unrealisedPnlPercent) : 0),
        symbol: sym,
        // An unscanned name has no signal, so nothing here may claim to know it is stretched.
        ...words(
          !known ? { title: `${sym} is extended`, detail: `${gap}. ${scoreRead(h)}` } : {
            title: h.riskState === 'overextended' && h.scanned !== false ? `${sym} is ${move} and extended` : `${sym} is ${move} on what you paid`,
            detail: `${h.unrealisedPnlPercent >= t.takeProfitPct ? (input.riskComfort ? `At or past the +${t.takeProfitPct}% mark ${lineOwner}. ` : `You have not set a level for it; Lyra's default mark is +${t.takeProfitPct}%, and it is past that. `) : ''}${scoreRead(h)}`,
          },
          !known ? { title: `${sym} is extended`, detail: `${gap}. ${scoreRead(h)}` } : {
            title: h.scanned === false ? `${sym} is ${move} on what you paid - bank some?` : `${sym} is ${move} and extended - bank some?`,
            detail: `${h.scanned === false ? `Lyra does not score ${sym}, so it has no read on where it goes next.` : `${sym} is up into extended territory.`} Taking a portion off locks in the gain on that portion. Your call, at your broker.`,
          },
        ),
        href,
      });
      continue;
    }

    // 5. Concentration - one name too large for the book.
    // A book of one name is 100% that name by arithmetic: right after a first holding Home read a red
    // "MSFT is 100% of your book" (board row 575). There is nothing to trim it against, so no finding.
    if (unchecked.length === 0 && h.portfolioWeight > t.maxPositionPct && !isWholeBook(h, holdings)) {
      actions.push({
        id: `conc-${sym}`,
        kind: 'trim_concentration',
        urgency: 'urgent',
        priority: 60 + (h.portfolioWeight - t.maxPositionPct),
        symbol: sym,
        ...words(
          { title: `${sym} is ${Math.round(h.portfolioWeight)}% of your book`, detail: `Over ${capLine}. ${scoreRead(h)}` },
          {
            title: `${sym} is ${Math.round(h.portfolioWeight)}% of your book - concentrated`,
            detail: `${sym} is over your ${t.maxPositionPct}% single-position cap. One bad day in one name should not sink the whole plan - trimming back spreads the risk.`,
          },
        ),
        href,
      });
      continue;
    }

    // 6. A name you already hold has scored Strong again. Said as what happened: the score's market test has no
    // verdict yet (Track Record), so the words must not make the score a reason to buy more.
    if (h.riskState === 'opportunity') {
      actions.push({
        id: `add-${sym}`,
        kind: 'add_opportunity',
        urgency: 'opportunity',
        priority: 40 + Math.max(0, h.scoreDelta ?? 0),
        symbol: sym,
        ...words(
          { title: `${sym} has a setup open${move && ` (${move})`}`, detail: `A name you already hold. ${scoreRead(h)}` },
          {
            title: `${sym} is setting up again${move && ` (${move})`}`,
            detail: `${sym}, a name you already hold, is in the Strong band (${isKnown(h.signalScore) ? `score ${h.signalScore}` : NO_SCORE_YET}${h.scoreDelta ? `, ${h.scoreDelta > 0 ? '+' : ''}${h.scoreDelta}` : ''}). ${SCORE_UNTESTED}`,
          },
        ),
        href,
      });
    }
  }

  // 7. Idle cash - capital that is not working toward the goal.
  const cash = Math.max(0, Number(input.cashAvailable) || 0);
  const equity = Math.max(0, Number(input.equity) || 0);
  const idleShare = equity > 0 ? (cash / equity) * 100 : 0;
  const hasProtectItem = actions.some((a) => a.urgency === 'exit' || a.urgency === 'urgent');
  if (unchecked.length === 0 && cash > 0 && idleShare >= t.idleCashPct && !hasProtectItem) {
    actions.push({
      id: 'deploy-cash',
      kind: 'deploy_cash',
      urgency: 'info',
      priority: 30,
      ...words(
        { title: `${Math.round(idleShare)}% of your account is cash`, detail: 'From the cash figure in your settings and the priced value of your holdings.' },
        {
          title: `${Math.round(idleShare)}% of your account is idle cash`,
          detail: `Cash at rest earns nothing toward your goal. When a setup on your watchlist or the radar fits your plan, put some of it to work - sized in the Trade Plan.`,
        },
      ),
      href: '/plan',
    });
  }

  // 8. Behind on pace - a gentle contribution nudge (only if nothing urgent is competing).
  if (input.goalBehind && !hasProtectItem) {
    actions.push({
      id: 'goal-pace',
      kind: 'goal_behind',
      urgency: 'info',
      priority: 20,
      ...words(
        { title: 'Behind pace on your goal', detail: 'At your current top-up the target is a long way off.' },
        {
          title: 'Behind pace on your goal',
          detail: 'At your current top-up the target is a long way off. Increasing the monthly contribution moves the goal closer far more reliably than reaching for risk.',
        },
      ),
      // The money goal is set in the goal panel on Home (GoalCockpit), not on /settings. ?goal=1 shows
      // that panel even when the reader's Home has it off.
      href: '/?goal=1#goal',
    });
  }

  actions.sort((a, b) => b.priority - a.priority);
  const top = actions.slice(0, limit);

  if (top.length === 0 && unchecked.length > 0) {
    // Not an all-clear: the loss lines and weights have not been checked.
    const detail = unchecked.some((h) => h.splitCheck === 'pending')
      ? 'Checking share splits before weights and moves are read.'
      : 'Share splits could not be read, so weights and some moves are not checked.';
    return [{ id: 'splits-unchecked', kind: 'all_clear', urgency: 'info', priority: 0, title: 'Nothing flagged yet', detail, href: '/portfolio' }];
  }

  if (top.length === 0) {
    return [
      {
        id: 'all-clear',
        kind: 'all_clear',
        urgency: 'info',
        priority: 0,
        ...words(
          {
            title: 'Nothing flagged on your book',
            detail: holdings.length ? 'No position is past a loss line, over the single-position mark, or flagged for risk.' : 'No open positions yet.',
          },
          {
            title: 'Nothing needs action - your book is within plan',
            detail: holdings.length
              ? 'No position is through a loss line, over-concentrated, or flagged for risk. Hold your plan and let the winners work.'
              : 'No open positions yet. When a setup fits your plan, size it in the Trade Plan and act at your broker.',
          },
        ),
        href: holdings.length ? '/portfolio' : '/plan',
      },
    ];
  }
  return top;
}
