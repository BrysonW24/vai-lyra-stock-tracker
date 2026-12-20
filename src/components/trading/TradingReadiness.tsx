'use client';

/**
 * Bot Readiness surface - renders the REAL output of the deterministic pre-trade
 * risk engine alongside the honest gate checklist that must pass before live
 * trading could ever exist. Display-only: nothing on this page can place,
 * approve, simulate, or toggle anything. Live broker execution is intentionally
 * not implemented in this codebase, and AI has no write path into any of it.
 *
 * Props are plain serialisable values computed server-side in app/trading/page.tsx.
 */

import { useState } from 'react';
import { ChevronRight, OctagonMinus, ShieldCheck } from 'lucide-react';
import { Action, HeadlineFigure, ICON, IconTile, ListCard, Notice, Tag } from '@/components/ScreenKit';
import { PageHeader, Sheet } from '@/components/ScreenKitForms';
import { LocalTime } from '@/components/LocalTime';
import { DataMark } from '@/components/phone/DataLabel';
import type { PreTradeCheck, PreTradeReport, TradingMode } from '@/lib/trading/types';

export interface KillSwitchInfo {
  id: string;
  label: string;
  description: string;
}

export interface DemoIntentSummary {
  symbol: string;
  side: string;
  orderType: string;
  quantity: number;
  notionalValue: number;
  strategyId: string;
  reasonCode: string;
}

export interface TradingReadinessProps {
  report: PreTradeReport;
  killSwitches: KillSwitchInfo[];
  demoIntent: DemoIntentSummary;
  /** The checks whose limit is not set at all (0), so they read "No ... limit set" rather than "over". */
  unsetLimits?: string[];
  /** The example account's trading mode: the mode check's pass line names it. */
  tradingMode: TradingMode;
}

/** Every gate that must pass before live execution is even considered. All honestly unchecked. */
const REQUIRED_GATES: { label: string; summary: string; requirement: string }[] = [
  {
    label: 'Back-tests hold up',
    summary: 'On data never seen',
    requirement: 'Walk-forward backtests must hold up on data the strategy has never seen.',
  },
  {
    label: 'Paper trading proves it',
    summary: '30 trades, positive after costs',
    requirement: 'At least 30 completed paper trades (n>=30) with positive expectancy after costs.',
  },
  {
    label: 'Risk limits set',
    summary: 'Daily loss and position size',
    requirement: 'Daily loss limit and position limits set to reviewed, non-zero values.',
  },
  {
    label: 'Broker connected',
    summary: 'Sandbox first',
    requirement: 'A sandbox/paper broker connection passing health checks before any live key exists.',
  },
  {
    label: 'Safety switches tested',
    summary: 'Each one, in a drill',
    requirement: 'Every kill switch tripped in a drill and verified to halt all activity.',
  },
  {
    label: 'A person approves',
    summary: 'Every order',
    requirement: 'A human explicitly approves every intent - no unattended execution path.',
  },
  {
    label: 'Legal review done',
    summary: 'Licensing and tax',
    requirement: 'Regulatory, licensing, and tax review of automated execution completed.',
  },
];

const AI_BOUNDARY_POINTS: string[] = [
  'AI never creates orders. Order intents only ever come from deterministic strategy code.',
  'AI may only explain intents. It gets read-only access to a finished pre-trade report, nothing more.',
  'Deterministic code + your approval decide. The risk engine and explicit human sign-off gate everything.',
];

const panels = { switches: 'Safety switches', example: 'Example blocked order', why: 'Why it stays off' };
// The render's .tag.mut: the kit Tag's pill in the well colour, for a state that is neither good nor a
// warning ("Not met", "Inactive", "Sample"). The kit Tag has no such kind yet.
const mutedTag = 'inline-block shrink-0 rounded-full bg-well px-[10px] py-[2px] text-xs font-semibold text-ink-2';
// The render's rows (.rows li): 52px, the name 16px semibold (by pixels: on the 15px root, `text-base`
// paints 15px), the line under it 12px.
const ROW = 'flex min-h-[52px] w-full items-center gap-[12px] py-1.5 text-left';
const NAME = 'block text-[16px] font-semibold leading-6 text-ink';
const UNDER = 'block text-xs text-ink-3';

/**
 * The safety switches as the render's sheet names them: what each stops, in a few words, with the six it
 * draws first. The engine's longer sentences stay in the engine. A switch the engine adds later shows
 * its own sentence until it has words here.
 */
const SWITCH_WORDS: Record<string, string> = {
  global: 'Stops everything',
  user: 'Stops this account',
  strategy: 'Stops one strategy',
  broker: 'On an outage',
  symbol: 'Blocks one ticker',
  daily_loss: 'At the loss limit',
  theme: 'Blocks one theme',
  error_rate: 'On too many errors',
  slippage: 'On fills worse than allowed',
  data_staleness: 'On out-of-date prices',
  ai_system: 'Stops the AI layer',
};
const SWITCH_ORDER = Object.keys(SWITCH_WORDS);

/**
 * Each check as one plain line, as the render's example sheet draws them ("Trading is disabled", "No daily
 * loss limit set"): what failed, or what held. No code names, no raw figures. A check the engine adds later
 * shows its own label or reason until it has words here.
 */
const CHECK_WORDS: Record<string, { pass?: string; fail: string; unset?: string }> = {
  // Its pass line names the mode (MODE_WORDS): "enabled" alone read as if real trading were on.
  trading_mode: { fail: 'Trading is disabled' },
  no_live_execution: { pass: 'No live trading', fail: 'Live trading is not built' },
  kill_switches: { pass: 'No safety switch on', fail: 'A safety switch is on' },
  strategy_allowed: { pass: 'Strategy allowed', fail: 'Strategy not on the allowed list' },
  symbol_not_blocked: { pass: 'Ticker not blocked', fail: 'Ticker is blocked' },
  theme_not_blocked: { pass: 'Theme not blocked', fail: 'Theme is blocked' },
  market_open: { pass: 'Market open', fail: 'Market closed' },
  symbol_tradable: { pass: 'Ticker not halted', fail: 'Ticker halted' },
  broker_connected: { pass: 'Broker connected', fail: 'No broker connected' },
  quote_fresh: { pass: 'Price is current', fail: 'Price is out of date' },
  max_order_notional: { pass: 'Order within the size limit', fail: 'Order over the size limit', unset: 'No order size limit set' },
  max_position_pct: { pass: 'Position within the size limit', fail: 'Position over the size limit' },
  max_daily_loss: { pass: 'Daily loss within the limit', fail: 'Daily loss limit reached', unset: 'No daily loss limit set' },
  max_drawdown: { pass: 'Drawdown within the limit', fail: 'Drawdown limit reached' },
  liquidity: { pass: 'Enough trading each day', fail: 'Too little trading each day' },
  spread: { pass: 'Spread within the limit', fail: 'Spread too wide' },
  earnings_blackout: { pass: 'No earnings due', fail: 'Earnings due soon' },
  news_blackout: { pass: 'No news risk flagged', fail: 'News risk flagged' },
  duplicate: { pass: 'Not a repeat order', fail: 'A repeat of an open order' },
  intent_sane: { pass: 'Order figures make sense', fail: 'Order figures do not make sense' },
};
/**
 * The mode check's pass line, by the mode it passed on. Only the two paper modes get past the next check;
 * a live one is said as a setting ("Set to ..."), and the next line says live trading is not built.
 */
const MODE_WORDS: Record<TradingMode, string> = {
  disabled: 'Trading is disabled',
  paper_only: 'Paper trading only',
  approval_required: 'Paper trading, you approve each order',
  live_limited: 'Set to limited live trading',
  live_full: 'Set to live trading',
};
/** The blocks the render shows first: trading switched off, then the limits not set. */
const FIRST_BLOCKS = ['trading_mode', 'no_live_execution', 'max_daily_loss', 'max_order_notional'];

function checkLine(check: PreTradeCheck, unset: string[], mode: TradingMode): string {
  const words = CHECK_WORDS[check.id];
  if (check.passed && check.id === 'trading_mode') return MODE_WORDS[mode];
  if (check.passed) return words?.pass ?? check.label;
  if (words?.unset && unset.includes(check.id)) return words.unset;
  return words?.fail ?? check.detail;
}

function firstBlocksFirst(blocks: PreTradeCheck[]): PreTradeCheck[] {
  const rank = (check: PreTradeCheck) => {
    const at = FIRST_BLOCKS.indexOf(check.id);
    return at === -1 ? FIRST_BLOCKS.length : at;
  };
  return blocks.map((check, at) => ({ check, at })).sort((a, b) => rank(a.check) - rank(b.check) || a.at - b.at).map(({ check }) => check);
}

/** "Show all 11": a row of the list, as drawn, that opens the rest in place. */
function ShowAllRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <button type="button" onClick={onPress} className={`${ROW} transition hover:bg-panel`}>
        <span className={`min-w-0 flex-1 ${NAME}`}>{label}</span>
        <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
      </button>
    </li>
  );
}

export function TradingReadiness({ report, killSwitches, demoIntent, unsetLimits = [], tradingMode }: TradingReadinessProps) {
  const [panel, setPanel] = useState<keyof typeof panels | null>(null);
  const [all, setAll] = useState(false);
  const blocked = report.blocking.length;
  const passed = report.checks.filter(c => c.passed).length;
  const checks = [...firstBlocksFirst(report.blocking), ...report.checks.filter(c => c.passed || c.severity !== 'blocking')];
  const rankSwitch = (id: string) => (SWITCH_ORDER.includes(id) ? SWITCH_ORDER.indexOf(id) : SWITCH_ORDER.length);
  const switches = killSwitches.map((sw, at) => ({ sw, at })).sort((a, b) => rankSwitch(a.sw.id) - rankSwitch(b.sw.id) || a.at - b.at).map(({ sw }) => sw);

  return (
    <div className="mx-auto max-w-xl space-y-3 pb-8">
      <PageHeader title="Live trading" backHref="/education" />
      <section className="terminal-panel rounded-panel p-4">
        <HeadlineFigure label="Live trading" value="Off" note={`0 of ${REQUIRED_GATES.length} gates met`} />
      </section>
      {/* The render's small capitals over the gates; each gate opens on its full requirement. */}
      <ListCard title="Before it can turn on" titleLook="label">
        {REQUIRED_GATES.map(gate => (
          <li key={gate.label} className="border-b border-line last:border-0">
            <details>
              <summary className={`${ROW} cursor-pointer list-none justify-between [&::-webkit-details-marker]:hidden`}>
                <span className="min-w-0 flex-1"><span className={NAME}>{gate.label}</span>
                  <span className={UNDER}>{gate.summary}</span></span>
                <span className={mutedTag}>Not met</span>
              </summary>
              <p className="pb-3 text-sub text-ink-2">{gate.requirement}</p>
            </details>
          </li>
        ))}
      </ListCard>
      <ListCard label="Trading safeguards">
        {(['switches', 'example'] as const).map(key => (
          <li key={key} className="border-b border-line last:border-0">
            <button className={ROW} type="button" aria-haspopup="dialog"
              onClick={() => { setAll(false); setPanel(key); }}>
              {/* The render's icons: a stop sign for the switches, a shield with a tick for the example. */}
              <IconTile icon={key === 'switches' ? OctagonMinus : ShieldCheck} group="learn" row />
              <span className="min-w-0 flex-1"><span className={NAME}>{panels[key]}</span>
                <span className={UNDER}>{key === 'switches' ? 'Display only' : 'Made-up ticker'}</span></span>
              <span className="shrink-0 text-sub text-ink-2">{key === 'switches' ? `${killSwitches.length} ready` : `${blocked} blocks`}</span>
              <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
            </button>
          </li>
        ))}
      </ListCard>
      {/* The render's quiet white button: the one gradient on this screen is the Lyra mark. */}
      <Action href="/paper-bot" quiet wide>Open the Paper Bot</Action>
      <p className="text-center text-xs text-ink-3">Lyra does not place trades.{' '}
        <button type="button" className="min-h-[44px] text-blue-info underline" onClick={() => setPanel('why')}>Why it stays off</button>
      </p>
      <Sheet open={!!panel} title={panel ? panels[panel] : ''} onClose={() => setPanel(null)}>
        {panel === 'why' && <div className="space-y-3 text-sub">
          <p>Live broker execution is off. Lyra tests strategies on paper first, with simulated fills. Every gate must pass before live trading could even be considered.</p>
          {AI_BOUNDARY_POINTS.map(line => <p key={line}>{line}</p>)}
        </div>}
        {panel === 'switches' && <>
          <p className="text-sub text-ink-3">Display only. These are the safety switches for the example account.</p>
          <ul>
            {switches.slice(0, all ? undefined : 6).map(sw => (
              <li key={sw.id} className={`${ROW} border-b border-line last:border-b-0`}>
                <span className="min-w-0 flex-1"><span className={NAME}>{sw.label}</span><span className={UNDER}>{SWITCH_WORDS[sw.id] ?? sw.description}</span></span>
                <span className={mutedTag}>Inactive</span>
              </li>
            ))}
            {!all && switches.length > 6 && <ShowAllRow label={`Show all ${switches.length}`} onPress={() => setAll(true)} />}
          </ul>
        </>}
        {panel === 'example' && <div className="space-y-3 text-sub">
          {/* V4-046 (Lyra-comms ruling): the example is labelled before its first figure. */}
          <p role="note"><DataMark kind="example" /> Demo - not your account. The order and market figures are made up.</p>
          <Notice kind="caution" headline={blocked ? `Blocked by ${blocked} checks` : 'Checks complete'} lines={[`${passed} passed, ${report.warnings.length} warnings`]} />
          {/* As the render's sheet: the order, then one line a check, an amber tag on a block (the kit
              keeps red for "down"). */}
          <ul>
            <li className={`${ROW} border-b border-line`}>
              <span className="min-w-0 flex-1"><span className={NAME}>{demoIntent.symbol} · Example Co</span>
                <span className={UNDER}>Made-up ticker · {demoIntent.side} {demoIntent.quantity}</span></span>
              <span className={mutedTag}>Sample</span>
            </li>
            {checks.slice(0, all ? undefined : 2).map(c => (
              <li key={c.id} className={`${ROW} border-b border-line last:border-b-0`}>
                <span className={`min-w-0 flex-1 ${NAME}`}>{checkLine(c, unsetLimits, tradingMode)}</span>
                <Tag kind={c.passed ? 'good' : 'caution'}>{c.passed ? 'Pass' : c.severity === 'blocking' ? 'Block' : 'Warning'}</Tag>
              </li>
            ))}
            {!all && checks.length > 2 && <ShowAllRow label={`Show all ${checks.length} checks`} onPress={() => setAll(true)} />}
          </ul>
          {/* The render's sheet ends at "Show all 20 checks": the order's value and type, when it was checked
              and whether it needs approval sit at the end of the full list, one tap deeper. */}
          {(all || checks.length <= 2) && <p className="break-words text-xs text-ink-3">US${demoIntent.notionalValue.toLocaleString('en-US')} · {demoIntent.orderType} order<br />
            Checked <LocalTime iso={report.evaluatedAt} /> · needs approval: {report.requiresApproval ? 'yes' : 'no'}</p>}
        </div>}
      </Sheet>
    </div>
  );
}
