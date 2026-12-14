/**
 * The next steps offered when the chat opens, before any question (AI agents, step 1). No model is
 * asked. POST { soloContext? } - a Solo reader's book stays on their device unless their browser
 * sends it here; an account is read under the reader's own session.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { nextSteps } from '@/lib/ai/next-steps';
import { readerInterests } from '@/lib/ai/reader-interests';
import { sanitiseSoloContext } from '@/lib/ai/solo-context';
import { guardAiRoute } from '@/lib/api/ai-guard';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const guard = await guardAiRoute<{ soloContext?: unknown }>(request, { scope: 'next-steps' });
  if (!guard.ok) return guard.response;
  const soloContext = sanitiseSoloContext(guard.body?.soloContext);
  const interests = await readerInterests({ authenticated: guard.authenticated, soloContext });
  const steps = nextSteps(interests);
  return NextResponse.json({ ok: true, suggestions: steps.map((step) => step.text), nextSteps: steps });
}
