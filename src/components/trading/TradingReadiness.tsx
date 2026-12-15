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
import { ChevronRight, ListChecks, ShieldCheck } from 'lucide-react';
import { Action, HeadlineFigure, IconTile, ListCard, Tag } from '@/components/ScreenKit';
import { PageHeader, Sheet } from '@/components/ScreenKitForms';
import { LocalTime } from '@/components/LocalTime';
import { DataMark } from '@/components/phone/DataLabel';
import type { PreTradeReport } from '@/lib/trading/types';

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
const mutedTag = 'shrink-0 rounded-cell bg-ground px-2 py-1 text-xs font-semibold text-ink-2';

export function TradingReadiness({ report, killSwitches, demoIntent }: TradingReadinessProps) {
  const [panel, setPanel] = useState<keyof typeof panels | null>(null);
  const [all, setAll] = useState(false);
  const blocked = report.blocking.length;
  const passed = report.checks.filter(c => c.passed).length;
  const checks = [...report.blocking, ...report.checks.filter(c => c.passed || c.severity !== 'blocking')];

  return (
    <div className="mx-auto max-w-xl space-y-3 pb-8">
      <PageHeader title="Live trading" backHref="/education" />
      <section className="terminal-panel rounded-panel p-4">
        <HeadlineFigure label="Live trading" value="Off" note={`0 of ${REQUIRED_GATES.length} gates met`} />
      </section>
      <ListCard title="Before it can turn on">
        {REQUIRED_GATES.map(gate => (
          <li key={gate.label} className="border-b border-line last:border-0">
            <details>
              <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-2 py-2 [&::-webkit-details-marker]:hidden">
                <span><span className="block text-body font-semibold">{gate.label}</span>
                  <span className="block text-sub text-ink-3">{gate.summary}</span></span>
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
            <button className="flex min-h-[52px] w-full items-center gap-2 py-2 text-left" type="button" aria-haspopup="dialog"
              onClick={() => { setAll(false); setPanel(key); }}>
              <IconTile icon={key === 'switches' ? ShieldCheck : ListChecks} group="learn" row />
              <span className="min-w-0 flex-1"><span className="block text-body font-semibold">{panels[key]}</span>
                <span className="block text-sub text-ink-3">{key === 'switches' ? 'Display only' : 'Made-up ticker'}</span></span>
              <span className="text-sub font-medium">{key === 'switches' ? `${killSwitches.length} ready` : `${blocked} blocks`}</span>
              <ChevronRight size={16} aria-hidden className="text-ink-3" />
            </button>
          </li>
        ))}
      </ListCard>
      <Action href="/paper-bot" block>Open the Paper Bot</Action>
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
          <ul className="divide-y divide-line">
            {killSwitches.slice(0, all ? undefined : 6).map(sw => (
              <li key={sw.id} className="flex items-center justify-between gap-2 py-2">
                <span><strong>{sw.label}</strong><span className="block text-sub text-ink-3">{sw.description}</span></span>
                <span className={mutedTag}>Inactive</span>
              </li>
            ))}
          </ul>
          {!all && killSwitches.length > 6 && <Action block quiet onClick={() => setAll(true)}>Show all {killSwitches.length}</Action>}
        </>}
        {panel === 'example' && <div className="space-y-3 text-sub">
          <p role="note"><DataMark kind="example" /> Demo - not your account. The order and market figures are made up.</p>
          <HeadlineFigure value={blocked ? `Blocked by ${blocked} checks` : 'Checks complete'} note={`${passed} passed, ${report.warnings.length} warnings`} />
          <p><b>{demoIntent.symbol} · Example Co</b><br />Made-up ticker · {demoIntent.side} {demoIntent.quantity} · {demoIntent.orderType}</p>
          <ul className="divide-y divide-line">{checks.slice(0, all ? undefined : 2).map(c => (
            <li key={c.id} className="flex items-start justify-between gap-2 py-2">
              <span><b>{c.label}</b><span className={`block text-xs ${c.passed ? 'text-ink-3' : c.severity === 'blocking' ? 'text-negative-soft' : 'text-accent'}`}>{c.detail}</span></span>
              <Tag kind={c.passed ? 'good' : 'caution'}>{c.passed ? 'Pass' : c.severity === 'blocking' ? 'Block' : 'Warning'}</Tag>
            </li>
          ))}</ul>
          {!all && checks.length > 2 && <Action block quiet onClick={() => setAll(true)}>Show all {checks.length} checks</Action>}
          {all && <p className="break-words text-xs text-ink-3">US${demoIntent.notionalValue.toLocaleString('en-US')} · {demoIntent.strategyId} · {demoIntent.reasonCode}<br />
            Checked <LocalTime iso={report.evaluatedAt} /> · needs approval: {report.requiresApproval ? 'yes' : 'no'}</p>}
        </div>}
      </Sheet>
    </div>
  );
}
