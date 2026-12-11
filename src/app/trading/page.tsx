/**
 * Live trading, switched off (future-trading surface). Server-side it builds an example order on a
 * made-up ticker (EXMPL: a sample never names a real company, V4-059/V4-046) as a
 * paper OrderIntent, runs it through the REAL deterministic pre-trade risk engine
 * with DEFAULT_TRADING_SETTINGS (trading disabled, no limits configured), and
 * renders the genuinely failing report. No execution path exists anywhere here -
 * the page exists to show the engine refusing a trade, honestly.
 */
import { Bot, ArrowRight, FlaskConical } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { TradingReadiness } from '@/components/trading/TradingReadiness';
import { getDashboardData } from '@/lib/data';
import { ALL_KILL_SWITCHES, buildIdempotencyKey, runPreTradeChecks } from '@/lib/trading/risk-engine';
import { DEFAULT_TRADING_SETTINGS } from '@/lib/trading/types';
import type { KillSwitchState, OrderIntent, PreTradeContext } from '@/lib/trading/types';
import { todayHere } from '@/lib/today-here';
import { savedZone } from '@/lib/local-day-server';

export const metadata = { title: 'Live trading (switched off)' };

export default async function TradingPage() {
  const [data, zone] = await Promise.all([getDashboardData(), savedZone()]);

  const now = new Date();
  const isoDay = todayHere(now, zone);
  const strategyId = 'momentum_recovery';
  // A made-up ticker: an example order never sits beside a real company's name (V4-046).
  const symbol = 'EXMPL';
  const side = 'buy' as const;

  // Demo paper intent - drafted by deterministic strategy logic, never by AI.
  const intent: OrderIntent = {
    id: `demo-${strategyId}-${symbol.toLowerCase()}-${isoDay}`,
    userId: 'demo-user',
    strategyId,
    strategyVersion: '1.0.0',
    symbol,
    side,
    orderType: 'limit',
    quantity: 10,
    notionalValue: 1850,
    limitPrice: 185,
    timeInForce: 'day',
    reasonCode: 'momentum_recovery_entry',
    // Intentionally empty: this page demos the ENGINE REFUSING the intent - nothing
    // renders these snapshots, and stuffing them with invented indicator readings
    // (rsi 41.2, "Volume 1.8x the 20-day average"...) left fabricated numbers waiting
    // to leak the day a surface starts rendering them (2026-08-11 audit).
    signalSnapshot: {},
    riskSnapshot: {},
    evidenceSnapshot: [],
    status: 'drafted',
    idempotencyKey: buildIdempotencyKey(strategyId, symbol, side, isoDay),
    createdAt: now.toISOString(),
  };

  // Default settings: trading disabled, zero notional limit, no daily loss limit.
  // The engine must refuse this intent - that refusal is the whole demo.
  const killSwitches: KillSwitchState[] = ALL_KILL_SWITCHES.map((sw) => ({ id: sw.id, active: false }));
  const ctx: PreTradeContext = {
    settings: { userId: 'demo-user', ...DEFAULT_TRADING_SETTINGS },
    killSwitches,
    marketOpen: true,
    symbolTradable: true,
    quoteAgeSeconds: 4,
    maxQuoteAgeSeconds: 30,
    portfolioValue: 50000,
    currentPositionValue: 0,
    realisedDailyPnl: 0,
    portfolioDrawdownPct: 2.4,
    avgDailyDollarVolume: 38_000_000_000,
    minDollarVolume: 5_000_000,
    spreadPct: 0.02,
    maxSpreadPct: 0.5,
    earningsBlackout: false,
    newsRiskBlackout: false,
    openIntentKeys: [],
    brokerConnected: false,
    symbolTheme: 'ai-semiconductors',
  };

  const report = runPreTradeChecks(intent, ctx, now);

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <p role="note" className="rounded-panel border border-accent-border/60 bg-accent-tint px-3 py-2 text-xs text-accent">
          <span className="font-semibold">Demo - not your account.</span> The order, portfolio value, drawdown and
          market figures on this page are fixed examples that show the risk engine refusing a trade.
        </p>

        <TradingReadiness
          demoIntent={{
            symbol: intent.symbol,
            side: intent.side,
            orderType: intent.orderType,
            quantity: intent.quantity,
            notionalValue: intent.notionalValue,
            strategyId: intent.strategyId,
            reasonCode: intent.reasonCode,
          }}
          killSwitches={ALL_KILL_SWITCHES}
          report={report}
        />

        {/* How we're testing toward live + the meantime path to the Paper Bot */}
        <section className="terminal-panel rounded-panel p-3">
          <div className="flex items-center gap-2">
            <FlaskConical size={14} className="text-pending" />
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-title">How we earn the right to go live</h2>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-2">
            Live execution stays gated until a strategy <span className="text-ink-title">proves itself on paper first</span>. We test the entire pipeline on the <span className="text-ink-title">Paper Bot</span>: the AI explains readiness, deterministic code builds the order, the same risk engine above gates it, you approve, and fills are simulated at real prices with real fees and slippage. Every simulated trade builds the track record - and clears the readiness gates above - that a live bot would have to pass before a single real order is ever placed. Nothing here is optimised away when execution eventually ships; it is added <span className="text-ink-title">behind</span> this gate, not instead of it.
          </p>
          <a
            href="/paper-bot"
            className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-cell border border-pending/40 bg-blue-tint px-3 py-1.5 text-xs font-semibold text-pending transition hover:bg-blue-deep/30 sm:min-h-0"
          >
            <Bot size={13} /> In the meantime, use the Paper Bot <ArrowRight size={13} />
          </a>
        </section>

        <p className="text-[10px] text-ink-dim">
          Research only - not financial advice. No live trading exists in this product; the pre-trade engine
          output above is a deterministic demonstration, not an order.
        </p>
      </div>
    </AppShell>
  );
}
