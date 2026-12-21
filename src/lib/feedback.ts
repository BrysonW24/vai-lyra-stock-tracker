/**
 * Server-side feedback delivery. The in-app feedback box (one textarea, no account
 * needed) fans out to whichever sinks are configured via env; with none configured
 * it just logs so nothing is ever lost while wiring things up.
 *
 * Sinks:
 *  - GitHub issue:  GITHUB_FEEDBACK_TOKEN (fine-grained PAT, Issues write)
 *                   + GITHUB_FEEDBACK_REPO ("owner/repo")
 *  - Slack message: SLACK_FEEDBACK_WEBHOOK_URL (incoming webhook - simplest), or
 *                   SLACK_FEEDBACK_BOT_TOKEN + SLACK_FEEDBACK_CHANNEL (chat.postMessage)
 *
 * The issue is public, so it is filed only for a reader who saw that and agreed (`agreedPublic`).
 * Anything else that posts here (the star rating, a tab opened before issues were switched on)
 * reaches Slack or the log and never GitHub.
 */
import { gitHubIssueBody, type FeedbackType, type FiledIssue, type SentFrom } from '@/lib/feedback/issue';

export { coerceFeedbackType, forGitHubIssue, type FeedbackType, type FiledIssue } from '@/lib/feedback/issue';

export interface FeedbackItem {
  type: FeedbackType;
  message: string;
  email: string;
  /** The reader was shown the public issue and chose to post it. */
  agreedPublic: boolean;
  /** The box unless Ask says otherwise. */
  from?: SentFrom;
}

export interface FeedbackDelivery {
  /** It reached GitHub or Slack, somewhere a person reads. */
  filed: boolean;
  /** The issue GitHub opened. Null when none was: not asked for, not switched on, or refused. */
  issue: FiledIssue | null;
  /** GitHub was asked and never answered, so an issue may or may not be there. */
  unsure: boolean;
}

// Slack renders `emoji` + plain `name`; the issue's own tag (emoji included) is in feedback/issue.ts.
const SLACK: Record<FeedbackType, { name: string; emoji: string }> = {
  bug: { name: 'Bug', emoji: ':beetle:' },
  other: { name: 'Feedback', emoji: ':speech_balloon:' },
  idea: { name: 'Idea', emoji: ':bulb:' },
};

/** Outbound sink calls are bounded - a slow GitHub or Slack must not hold the request open. */
const SINK_TIMEOUT_MS = 8_000;
const RECHECK_TIMEOUT_MS = 4_000;
/** An issue with the same words opened this recently is the one this request just asked for. */
const JUST_FILED_MS = 2 * 60_000;

export function gitHubSink(): { repo: string; token: string } | null {
  const token = process.env.GITHUB_FEEDBACK_TOKEN?.trim();
  const repo = process.env.GITHUB_FEEDBACK_REPO?.trim(); // "owner/repo"
  return token && repo && /^[\w.-]+\/[\w.-]+$/.test(repo) ? { repo, token } : null;
}

/** Whether feedback becomes a GitHub issue here. Until it does, no page says GitHub or shows how feedback works. */
export const issuesAreOn = (): boolean => gitHubSink() !== null;

/** Where feedback goes on this copy, for the box to tell the reader. Never the token. */
export function feedbackChannel(): { publicRepo: string | null; privateContact: boolean } {
  const { SLACK_FEEDBACK_WEBHOOK_URL: webhook, SLACK_FEEDBACK_BOT_TOKEN: bot, SLACK_FEEDBACK_CHANNEL: channel } = process.env;
  return { publicRepo: gitHubSink()?.repo ?? null, privateContact: Boolean(webhook || (bot && channel)) };
}

/** Slack reads `&`, `<` and `>` as markup - `<!channel>` typed into the box would ping the channel. */
export function forSlack(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

type IssueRow = { number?: unknown; html_url?: unknown; title?: unknown; body?: unknown; created_at?: unknown };

function filedIssue(row: IssueRow): FiledIssue | null {
  if (typeof row.number !== 'number' || typeof row.html_url !== 'string') return null;
  return { number: row.number, url: row.html_url, at: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString() };
}

/**
 * The email is never sent here: the repository is public, so an address typed into the box would be
 * published. The Slack sink (private) carries it.
 */
async function fileGitHubIssue(item: FeedbackItem): Promise<{ issue: FiledIssue | null; unsure: boolean }> {
  const none = { issue: null, unsure: false };
  const sink = gitHubSink();
  if (!sink || !item.agreedPublic) return none;
  const endpoint = `https://api.github.com/repos/${sink.repo}/issues`;
  const headers = { Authorization: `Bearer ${sink.token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'lyra-feedback' };
  const issue = gitHubIssueBody(item.type, item.message, item.from);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(issue),
      signal: AbortSignal.timeout(SINK_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn('[feedback] GitHub issue failed:', res.status, await res.text());
      if (res.status < 500) return none;
    } else {
      const filed = filedIssue((await res.json()) as IssueRow);
      if (filed) return { issue: filed, unsure: false };
    }
  } catch (error) {
    console.warn('[feedback] GitHub issue error:', error);
  }
  // No clear answer is not a no: GitHub may have opened it, or still be opening it. Finding it settles that.
  // Not finding it settles nothing, because the list can be read before the issue is on it.
  try {
    const res = await fetch(`${endpoint}?state=all&sort=created&direction=desc&per_page=10`, { headers, cache: 'no-store', signal: AbortSignal.timeout(RECHECK_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`GitHub ${res.status}`);
    const rows = (await res.json()) as IssueRow[];
    const found = rows.find((row) => row.title === issue.title && row.body === issue.body && Date.now() - Date.parse(String(row.created_at)) < JUST_FILED_MS);
    const issueFound = found ? filedIssue(found) : null;
    return { issue: issueFound, unsure: issueFound === null };
  } catch {
    return { issue: null, unsure: true };
  }
}

function slackText(item: FeedbackItem, issueUrl: string | null): string {
  const { name, emoji } = SLACK[item.type];
  const lines = [`${emoji} *${name}* via in-app feedback`, '', forSlack(item.message)];
  if (item.email) lines.push('', `Contact: ${forSlack(item.email)}`);
  if (issueUrl) lines.push('', `GitHub issue: ${issueUrl}`);
  return lines.join('\n');
}

async function postToSlack(item: FeedbackItem, issueUrl: string | null): Promise<boolean> {
  const webhook = process.env.SLACK_FEEDBACK_WEBHOOK_URL;
  const botToken = process.env.SLACK_FEEDBACK_BOT_TOKEN;
  const channel = process.env.SLACK_FEEDBACK_CHANNEL;

  try {
    if (webhook) {
      const res = await fetch(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: slackText(item, issueUrl) }),
        signal: AbortSignal.timeout(SINK_TIMEOUT_MS),
      });
      if (res.ok) return true;
      console.warn('[feedback] Slack webhook failed:', res.status, await res.text());
      return false;
    }
    if (botToken && channel) {
      const res = await fetch('https://slack.com/api/chat.postMessage', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${botToken}`,
          'Content-Type': 'application/json; charset=utf-8',
        },
        body: JSON.stringify({ channel, text: slackText(item, issueUrl) }),
        signal: AbortSignal.timeout(SINK_TIMEOUT_MS),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) return true;
      console.warn('[feedback] Slack postMessage failed:', res.status, data.error ?? '');
      return false;
    }
  } catch (error) {
    console.warn('[feedback] Slack error:', error);
  }
  return false;
}

/** Fan the item out to every configured sink; log-only when none took it. */
export async function deliverFeedback(item: FeedbackItem): Promise<FeedbackDelivery> {
  const { issue, unsure } = await fileGitHubIssue(item);
  const slack = await postToSlack(item, issue?.url ?? null);

  if (!issue && !slack) {
    console.log('[feedback]', { type: item.type, email: item.email, message: item.message });
  }
  return { filed: issue !== null || slack, issue, unsure };
}
