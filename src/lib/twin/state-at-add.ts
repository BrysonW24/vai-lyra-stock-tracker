/**
 * "State at add" - the deterministic snapshot frozen onto a watchlist add (migration 034). Captures
 * the signal score, lifecycle stage, and backing strength a name was in AT THE MOMENT the user added
 * it, so the twin can later learn whether they gravitate to early (concept/funded) or late
 * (scaling/crowded) names. Pure read of the deterministic engine; best-effort (nulls on any miss).
 *
 * A null here means UNKNOWN, never "no fund backing": when the fund filings could not be read just now, the stage and
 * the backing strength both depend on them, so both are saved as null rather than frozen as a stage worked out without
 * the funds. The twin skips a null stage (model.ts counts only stage-tagged names), so an unknown add is left out of
 * the early-or-late lean instead of counting as an unbacked one.
 */
import { getDashboardData } from '@/lib/data';
import { getFundMovesRead } from '@/lib/investor-filings';
import { backingFor, buildLifecycleCandidates, type LifecycleStage } from '@/lib/small-cap-lifecycle';
import { knownScores } from '@/lib/score-words';

export interface StateAtAdd {
  signalScore: number | null;
  lifecycleStage: LifecycleStage | null;
  backingStrength: number | null;
}

export async function stateAtAdd(symbol: string): Promise<StateAtAdd> {
  const sym = symbol.toUpperCase();
  try {
    const data = await getDashboardData();
    const signal = data.signals.find((s) => s.symbol === sym);
    const momentumBySymbol = knownScores(data.signals);
    const funds = await getFundMovesRead();
    const signalScore = signal ? signal.score : null;
    if (funds.status === 'failed') return { signalScore, lifecycleStage: null, backingStrength: null };
    const candidate = buildLifecycleCandidates(momentumBySymbol, funds.moves).find((c) => c.symbol === sym);
    const backing = backingFor(sym, undefined, funds.moves);
    return {
      signalScore,
      lifecycleStage: candidate ? candidate.stage : null,
      backingStrength: backing ? backing.strength : null,
    };
  } catch {
    return { signalScore: null, lifecycleStage: null, backingStrength: null };
  }
}
