/**
 * Live trading, switched off (future-trading surface). Server-side it builds an example order on a
 * made-up ticker (EXMPL: a sample never names a real company, V4-059/V4-046) as a
 * paper OrderIntent, runs it through the REAL deterministic pre-trade risk engine
 * with DEFAULT_TRADING_SETTINGS (trading disabled, no limits configured), and
 * renders the genuinely failing report. No execution path exists anywhere here -
 * the page exists to show the engine refusing a trade, honestly.
 */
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
          tradingMode={ctx.settings.tradingMode}
          unsetLimits={[
            ...(ctx.settings.maxOrderNotional <= 0 ? ['max_order_notional'] : []),
            ...(ctx.settings.maxDailyLoss <= 0 ? ['max_daily_loss'] : []),
          ]}
        />
    </AppShell>
  );
}
