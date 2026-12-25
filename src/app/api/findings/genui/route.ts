import { NextRequest, NextResponse } from 'next/server';
import type { AiProvider } from '@/lib/ai/gateway';
import { askModel } from '@/lib/ai/model';
import { FINDINGS_VIEW } from '@/lib/ai/prompts/findings-view';
import { resolveAiCredentials } from '@/lib/ai/credentials';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { getDemoFinding } from '@/lib/findings/demo-findings';
import { getLiveFindings } from '@/lib/findings/server';
import { buildDefaultGenUIView, type GenUIFraming } from '@/lib/findings/genui';
import { getUserConstraints } from '@/lib/ai/user-context';
import { loadTwinForModel } from '@/lib/twin/repo';
import type { Finding } from '@/lib/findings/types';

/**
 * GenUI-in-drawer compose endpoint. [Phase 4b]
 * Resolves the finding SERVER-SIDE (demo fixture or the user's live projected findings) so the numbers
 * are engine-owned, asks the model to compose only the LAYOUT (referencing allow-listed metric keys),
 * validates + fabrication-guards the result, and falls back to the deterministic default view when
 * there is no key or the model misbehaves. The view never contains a number Lyra did not compute.
 */

interface GenUIRequest {
  findingId: string;
  // mode is accepted from the client payload but ignored by resolveAiCredentials (provider-keyed).
  ai?: { provider?: AiProvider; apiKey?: string; model?: string };
}

async function resolveFinding(findingId: string): Promise<Finding | null> {
  const demo = getDemoFinding(findingId);
  if (demo) return demo;
  const { findings: live } = await getLiveFindings();
  return live.find((f) => f.id === findingId) ?? null;
}

export async function POST(request: NextRequest) {
  try {
    const guard = await guardAiRoute<GenUIRequest>(request);
    if (!guard.ok) return guard.response;
    const body = guard.body;
    if (!body.findingId) return NextResponse.json({ ok: false, error: 'Missing finding id.' }, { status: 400 });

    const finding = await resolveFinding(body.findingId);
    if (!finding) return NextResponse.json({ ok: false, error: 'Finding not found.' }, { status: 404 });

    const fallback = buildDefaultGenUIView(finding);

    const creds = resolveAiCredentials(body.ai, { authenticated: false, aiIncluded: false, allowFreePool: true, component: 'findings_view' });
    if (creds.source === 'none') {
      return NextResponse.json({ ok: true, view: fallback, reason: 'no_key' });
    }

    // Read-only twin framing (authenticated users only). It tunes emphasis, never the numbers, and holds no pretend trade.
    let framing: GenUIFraming | undefined;
    if (guard.authenticated) {
      const [constraints, twin] = await Promise.all([
        getUserConstraints().catch(() => null),
        loadTwinForModel().catch(() => null),
      ]);
      framing = {
        riskPosture: twin?.reconciliation.statedRisk && twin.reconciliation.statedRisk !== 'unknown'
          ? twin.reconciliation.statedRisk
          : constraints?.riskComfort,
        preferredSignalKinds: twin?.topSignalKinds.map((k) => k.label),
      };
    }

    // The shared free pool charges its caller and global caps. A reader's own key uses
    // their quota. Every failed or invalid layout falls back to the engine-owned view.
    const reply = await askModel(FINDINGS_VIEW, { finding, framing }, { creds, identity: guard.identity });
    if (reply.ok) return NextResponse.json({ ok: true, view: reply.value });
    if (reply.failed === 'check') return NextResponse.json({ ok: true, view: fallback });
    return NextResponse.json({ ok: true, view: fallback, reason: reply.reason === 'budget' ? 'budget' : 'ai_error' });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 });
  }
}
