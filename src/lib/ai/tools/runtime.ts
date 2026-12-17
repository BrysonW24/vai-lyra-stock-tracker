/**
 * Fail-closed tool runtime. The ONLY path an agent's tool call may take. Before dispatching it
 * checks canAgentUseTool() (which rejects forbidden tools, unknown tools, and any tool not granted
 * to that agent in AGENT_TOOL_MATRIX). Forbidden tools (create_order, modify_position, ...) have no
 * case here at all - they are structurally unrunnable. This is the runtime enforcement the policy
 * layer was designed for and a hard prerequisite for the paper-trading agent.
 */
import { canAgentUseTool } from '@/lib/ai/policy';
import type { AiAgentName, AiToolName } from '@/lib/ai/policy';
import { ipoEvidence } from '@/lib/ai/ipo-facts';
import { readIposForAi } from '@/lib/ai/ipo-read';
import { searchEvidence, readSignals, readConvergence, readPortfolioOwn, readThemes, readTradingTwin, readTradePlan } from './index';

export class ToolDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolDeniedError';
  }
}

/**
 * Execute a read-only tool on behalf of an agent. Throws ToolDeniedError when the policy gate
 * rejects the call, so a denial is loud and auditable rather than silent.
 */
export async function executeTool(
  agent: AiAgentName,
  tool: AiToolName,
  args: Record<string, unknown> = {},
): Promise<unknown> {
  if (!canAgentUseTool(agent, tool)) {
    throw new ToolDeniedError(`agent "${agent}" is not permitted to use tool "${tool}"`);
  }
  switch (tool) {
    case 'search_evidence':
    {
      const query = String(args.query ?? '');
      const limit = typeof args.limit === 'number' ? args.limit : 6;
      // Listings come from the stored table, never the sample file; a failed read is returned as an item that says so.
      const listings = ipoEvidence(await readIposForAi(), query, limit);
      return [...listings, ...searchEvidence(query, limit)].slice(0, limit);
    }
    case 'read_signals':
      return readSignals(args.symbol ? String(args.symbol) : undefined);
    case 'read_convergence':
      return readConvergence(
        typeof args.limit === 'number' ? args.limit : 6,
        typeof args.minKinds === 'number' ? args.minKinds : 2,
      );
    case 'read_portfolio_own':
      return readPortfolioOwn();
    case 'read_themes':
      return readThemes(args.slug ? String(args.slug) : undefined);
    case 'read_trading_twin':
      return readTradingTwin();
    case 'read_trade_plan':
      return readTradePlan({
        symbol: String(args.symbol ?? ''),
        entryPrice: typeof args.entryPrice === 'number' ? args.entryPrice : undefined,
        stopPrice: typeof args.stopPrice === 'number' ? args.stopPrice : undefined,
        targetPrice: typeof args.targetPrice === 'number' ? args.targetPrice : undefined,
        riskPercentPerTrade: typeof args.riskPercentPerTrade === 'number' ? args.riskPercentPerTrade : undefined,
      });
    default:
      // Output-shaping tools (compose_alert_text, draft_research_note, classify_news,
      // explain_order_intent) are produced by the agent's own structured output, not executed here.
      throw new ToolDeniedError(`tool "${tool}" has no read-only runtime implementation`);
  }
}
