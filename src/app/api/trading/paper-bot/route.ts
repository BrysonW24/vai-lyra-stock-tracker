import { moneyNamed } from '@/lib/money-named';
import { NextRequest, NextResponse } from 'next/server';
import type { AiProvider } from '@/lib/ai/gateway';
import { proposeBotRun, executeBotRun } from '@/lib/trading/paper-bot';
import type { OrderIntent } from '@/lib/trading/types';
import { proposalCredentials } from '@/lib/trading/proposal-credentials';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { dispatchNotificationEvent } from '@/lib/notifications/dispatch';
import { buildPaperOrderIntent } from '@/lib/trading/order-intent-builder';
import { signClaim, verifyClaim, type IntentClaim, type IntentStage } from '@/lib/trading/intent-signing';
import { alertOwner, SIGN_IN_UNREAD } from '@/lib/trading/paper-account-repo';

interface PaperBotRequest {
  action: 'propose' | 'approve' | 'execute';
  symbol?: string;
  quantity?: number;
  intent?: OrderIntent;
  /** Server-signed capability from the previous step (proposed -> approve, approved -> execute). */
  token?: unknown;
  ai?: { provider: AiProvider; apiKey: string; model?: string };
  tour?: boolean;
}

/** A proposal the engine could not make, in words the screen can show. */
function proposalFailure(error: string | undefined, symbol: string): string {
  if (error === 'unknown_symbol') return `Lyra has no scan for ${symbol.toUpperCase()} yet, so there is nothing to assess.`;
  return error ?? 'error';
}

/** Build the signed claim for an intent at a given stage, bound to the caller and the tour flag. */
function claimFor(intent: OrderIntent, owner: string, stage: IntentStage, tour: boolean): IntentClaim {
  return { id: intent.id, symbol: intent.symbol, side: intent.side, quantity: intent.quantity, owner, stage, tour };
}

async function dispatchPaperBotNotification(params: {
  action: 'propose' | 'execute';
  symbol?: string;
  run: Awaited<ReturnType<typeof proposeBotRun>> | Awaited<ReturnType<typeof executeBotRun>>;
}) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return;
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return;

  try {
    if (params.run.status === 'proposed' && params.run.intent) {
      await dispatchNotificationEvent(supabase, {
        userId: user.id,
        type: 'paper_approval_required',
        severity: 'high',
        title: `${params.run.intent.symbol} paper approval required`,
        body: `${params.run.intent.side.toUpperCase()} ${params.run.intent.quantity} ${params.run.intent.symbol} is waiting for approval.`,
        triggerReason: 'The deterministic paper-bot risk gate passed and manual approval is required.',
        symbol: params.run.intent.symbol,
        relatedEntityType: 'order_intent',
        relatedEntityId: params.run.intent.id,
        relevanceScore: 100,
        url: '/paper-bot',
        dedupeKey: `paper_approval_required:${params.run.intent.id}`,
        payload: { intent: params.run.intent, report: params.run.report },
      });
    } else if (params.run.status === 'blocked_by_risk' && params.run.intent) {
      await dispatchNotificationEvent(supabase, {
        userId: user.id,
        type: 'risk_blocked',
        severity: 'high',
        title: `${params.run.intent.symbol} blocked by risk gate`,
        body: 'The paper bot blocked the action. No trade executed.',
        triggerReason: 'The deterministic risk engine failed at least one pre-trade check.',
        symbol: params.run.intent.symbol,
        relatedEntityType: 'order_intent',
        relatedEntityId: params.run.intent.id,
        relevanceScore: 100,
        url: '/paper-bot',
        dedupeKey: `risk_blocked:${params.run.intent.id}:${Date.now()}`,
        payload: { intent: params.run.intent, report: params.run.report },
      });
    } else if (params.run.status === 'paper_executed' && params.run.fill) {
      await dispatchNotificationEvent(supabase, {
        userId: user.id,
        type: 'paper_fill',
        severity: 'medium',
        title: `${params.run.fill.symbol} paper fill`,
        body: `Paper filled ${params.run.fill.side.toUpperCase()} ${params.run.fill.quantity} ${params.run.fill.symbol} @ ${moneyNamed(params.run.fill.fillPrice, params.run.fill.currency)}.`,
        triggerReason: 'You approved the paper order and the simulator filled it.',
        symbol: params.run.fill.symbol,
        relatedEntityType: 'paper_fill',
        relatedEntityId: params.run.fill.sourceOrderIntentId,
        relevanceScore: 100,
        url: '/paper-bot',
        dedupeKey: `paper_fill:${params.run.fill.sourceOrderIntentId}:${params.run.fill.fillTimestamp}`,
        payload: { fill: params.run.fill, intent: params.run.intent, report: params.run.report },
      });
    }
  } catch (error) {
    console.warn('[paper-bot] notification dispatch failed:', error instanceof Error ? error.message : error);
  }
}

/**
 * Paper-bot lifecycle endpoint - PAPER ONLY, no broker, no live path.
 *   propose : signal -> trade_readiness verdict -> deterministic OrderIntent -> risk gate
 *   approve : the approval gate - a pending_approval intent becomes approved (explicit user action)
 *   execute : an APPROVED intent only -> risk re-check at execution -> simulated paper fill
 * Any attempt to execute a non-approved intent is rejected: AI can never reach a fill.
 */
export async function POST(request: NextRequest) {
  try {
    const guard = await guardAiRoute<PaperBotRequest>(request, { scope: 'paper-bot' });
    if (!guard.ok) return guard.response;
    const { action, symbol, quantity, intent, token, ai } = guard.body;
    const tour = Boolean(guard.body.tour);
    // caller binds the signed capability so one user's token cannot be replayed by another.
    const caller = guard.identity;
    // Scopes the notification feed to the caller.
    const alerts = await alertOwner(guard);
    if (alerts === 'unread') return NextResponse.json({ ok: false, reason: SIGN_IN_UNREAD });
    const flagOwner = alerts.owner;

    if (action === 'propose') {
      if (tour) {
        const mockIntent = buildPaperOrderIntent({
          userId: 'local',
          symbol: symbol || 'AAPL',
          side: 'buy',
          quantity: quantity || 10,
          referencePrice: 150,
          signalSnapshot: { score: 100, status: 'optimal' },
          evidenceRefs: [],
          aiExplanation: 'Tour mode: Guaranteed to pass the AI evidence checks and risk gate.',
        });
        mockIntent.status = 'pending_approval';
        mockIntent.reasonCode = 'tour_mode';

        const run = {
          status: 'proposed' as const,
          verdict: { readiness: 'paper_trade_eligible', reasons: ['Tour mode: Perfect setup detected.', 'All risk checks overridden for onboarding.'], confidence: 0.99 },
          report: { passed: true, requiresApproval: true, blocking: [], warnings: [] },
          intent: mockIntent,
          requiresApproval: true
        };
        // Issue the proposed-stage capability (tour=true is bound in, so it cannot be flipped to a real fill).
        const proposedToken = signClaim(claimFor(mockIntent, caller, 'proposed', true));
        return NextResponse.json({ ok: true, ...run, token: proposedToken });
      }

      if (!symbol) return NextResponse.json({ ok: false, reason: 'bad_request' });
      const creds = proposalCredentials(ai);
      if (creds.source === 'none') return NextResponse.json({ ok: false, reason: 'no_key' });
      // The pool's per-caller caps are charged inside the model door, against this caller's identity.
      const run = await proposeBotRun({
        symbol,
        quantity: quantity && quantity > 0 ? quantity : 10,
        creds: { provider: creds.provider, apiKey: creds.apiKey, model: creds.model, source: creds.source },
        owner: flagOwner,
        identity: caller,
      });
      // No verdict means no draft: say why in words, and issue nothing that could be approved.
      if (run.status === 'error') return NextResponse.json({ ok: false, reason: proposalFailure(run.error, symbol) });
      await dispatchPaperBotNotification({ action: 'propose', symbol, run });
      // Only a genuine, risk-gate-passed proposal gets a capability; nothing else can be approved.
      const proposedToken = run.status === 'proposed' && run.intent ? signClaim(claimFor(run.intent, caller, 'proposed', false)) : undefined;
      return NextResponse.json({ ok: true, ...run, token: proposedToken });
    }

    if (action === 'approve') {
      if (!intent) return NextResponse.json({ ok: false, reason: 'no_intent' });
      // The server-signed capability - NOT the client's claimed status - is the gate. A fabricated
      // intent has no valid proposed-stage token, so it can never be approved.
      if (!verifyClaim(claimFor(intent, caller, 'proposed', tour), token)) {
        return NextResponse.json({ ok: false, reason: 'not_pending', intentStatus: intent.status });
      }
      const approved = { ...intent, status: 'approved' as const };
      const approvedToken = signClaim(claimFor(approved, caller, 'approved', tour));
      return NextResponse.json({ ok: true, status: 'approved', intent: approved, token: approvedToken });
    }

    if (action === 'execute') {
      if (!intent) return NextResponse.json({ ok: false, reason: 'no_intent' });
      // Approval gate: only a server-signed approved-stage capability may execute. AI / unapproved /
      // fabricated intents have no valid token, so none can ever reach a paper fill.
      if (!verifyClaim(claimFor(intent, caller, 'approved', tour), token)) {
        return NextResponse.json({ ok: false, reason: 'not_approved', intentStatus: intent.status });
      }

      // The tour flag is signed into the capability, so this branch is authentic - a real approved
      // intent (tour=false) can never be diverted into the fixed-price mock fill.
      if (tour) {
        // Tour fills are a SCRIPTED demonstration at a placeholder price - they are returned
        // for the tour UI only and are NEVER recorded or persisted into the paper account.
        // (Previously this branch wrote a $150 AAPL fill into the user's durable track record
        // - fabricated P/L in real analytics, removed in the 2026-08-11 audit.)
        const fill = {
          symbol: intent.symbol,
          side: intent.side,
          quantity: intent.quantity,
          fillPrice: 150,
          notional: intent.quantity * 150,
          simulatedFee: 0,
          simulatedSlippage: 0,
          fillTimestamp: new Date().toISOString(),
          sourceOrderIntentId: intent.id
        };
        const run = {
          status: 'paper_executed' as const,
          intent: { ...intent, status: 'paper_executed' as const },
          report: { passed: true, requiresApproval: true },
          fill
        };
        return NextResponse.json({ ok: true, ...run });
      }

      const run = await executeBotRun(intent, flagOwner);
      // The account did not keep it: say so in words, with no fill to show and no message sent.
      if (run.status === 'error') return NextResponse.json({ ok: false, reason: run.error ?? 'error' });
      await dispatchPaperBotNotification({ action: 'execute', symbol: intent.symbol, run });
      return NextResponse.json({ ok: true, ...run });
    }

    return NextResponse.json({ ok: false, reason: 'unknown_action' });
  } catch {
    return NextResponse.json({ ok: false, reason: 'error' });
  }
}
