import { NextResponse, type NextRequest } from 'next/server';
import { runPaperBotCommand } from '@/lib/trading/paper-bot-commands';
import type { AiCreds } from '@/lib/ai/run-agent';
import { proposalCredentials } from '@/lib/trading/proposal-credentials';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { DEMO_OWNER } from '@/lib/trading/notifications-store';

export const dynamic = 'force-dynamic';

interface CommandBody {
  line?: unknown;
  ai?: AiCreds;
}

/**
 * Paper-bot CLI endpoint. POST { line, ai } -> runs one command through the same paper-only engine the
 * UI buttons use. No live path exists in the command allowlist. Guarded: rate-limited, size-capped,
 * and the pending-intent state is keyed by the guard's caller identity so it cannot bleed across users.
 */
export async function POST(req: NextRequest) {
  const guard = await guardAiRoute<CommandBody>(req, { scope: 'paper-bot' });
  if (!guard.ok) return guard.response;

  const line = typeof guard.body.line === 'string' ? guard.body.line : '';
  // The same resolution as the propose button: the reader's own key, else the free pool - never a
  // key Lyra pays for. The pool's caps are charged in the model door, against guard.identity, and
  // only when a command actually asks a model (`propose`); the other commands are engine-only.
  const resolved = proposalCredentials(guard.body.ai);
  const creds: AiCreds = { provider: resolved.provider, apiKey: resolved.apiKey, model: resolved.model, source: resolved.source };
  // identity scopes the pending-intent state (per-caller); flagOwner scopes the notification feed
  // (per signed-in user, else the shared demo bucket) so one user's flags never surface to another.
  const flagOwner = guard.authenticated ? guard.identity : DEMO_OWNER;
  const result = await runPaperBotCommand(line, creds, guard.identity, flagOwner);
  return NextResponse.json(result);
}
