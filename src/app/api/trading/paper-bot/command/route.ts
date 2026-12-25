import { NextResponse, type NextRequest } from 'next/server';
import { runPaperBotCommand } from '@/lib/trading/paper-bot-commands';
import type { AiCreds } from '@/lib/ai/run-agent';
import { proposalCredentials } from '@/lib/trading/proposal-credentials';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { alertOwner, SIGN_IN_UNREAD } from '@/lib/trading/paper-account-repo';

export const dynamic = 'force-dynamic';

interface CommandBody {
  line?: unknown;
  ai?: AiCreds;
  /** The draft this page holds from an earlier command, signed by the server. */
  draft?: unknown;
}

/**
 * Paper-bot CLI endpoint. POST { line, ai } -> runs one command through the same paper-only engine the
 * UI buttons use. No live path exists in the command allowlist. Guarded: rate-limited, size-capped,
 * and a draft waiting for approval is held, signed, by the page that made it.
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
  // The draft is signed for this identity; alerts.owner scopes the notification feed.
  const alerts = await alertOwner(guard);
  if (alerts === 'unread') return NextResponse.json({ ok: false, kind: 'error', lines: [SIGN_IN_UNREAD] });
  const result = await runPaperBotCommand(line, creds, guard.identity, alerts.owner, guard.body.draft);
  return NextResponse.json(result);
}
