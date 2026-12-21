'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bug, Lightbulb, MessageSquare, type LucideIcon } from 'lucide-react';
import { Action, EmptyState, HeadlineRow, ListCard, Notice, SourceLine, type TileGroup } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { SettingsLoading } from '@/components/account/SettingsLoading';
import { SendFeedback } from '@/components/feedback/SendFeedback';
import { FEEDBACK_POSTED_EVENT, deviceRaised } from '@/lib/feedback/device';
import type { FeedbackType } from '@/lib/feedback/issue';
import { RAISED_LIMIT, joinRaised, withStates, type IssueState, type MineAnswer, type RaisedIssue, type RaisedRow } from '@/lib/feedback/raised';
import { howItWorks } from '@/lib/how-it-works-links';

const KIND: Record<FeedbackType, { icon: LucideIcon; group: TileGroup }> = {
  idea: { icon: Lightbulb, group: 'practice' },
  bug: { icon: Bug, group: 'desk' },
  other: { icon: MessageSquare, group: 'discover' },
};

/**
 * `unread` has no words: a state that is not known is not shown at all. `missing` says only that the number
 * was not found: a moved issue, or a changed repository, reads the same as a deleted one and its link still works.
 */
const STATE: Record<Exclude<IssueState, 'unread'>, string> = {
  open: 'Open',
  closed: 'Closed',
  not_planned: 'Closed, not planned',
  missing: 'Not found on GitHub',
};

/** The rows this browser kept show at once, and the answer adds the account's rows and every state. */
type Loaded = { device: RaisedIssue[]; answer: MineAnswer | 'waiting' | 'failed' };

function dayOf(at: string): string {
  const when = new Date(at);
  const thisYear = when.getFullYear() === new Date().getFullYear();
  return when.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', ...(thisYear ? {} : { year: 'numeric' }) });
}

const timeOf = (at: string) => new Date(at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '');

function IssueRow({ issue }: { issue: RaisedRow }) {
  const { icon, group } = KIND[issue.kind];
  const facts = `#${issue.number} · ${dayOf(issue.at)}`;
  const state = issue.state === 'unread' ? null : <span className={`font-semibold ${issue.state === 'open' ? 'text-positive' : 'text-ink-2'}`}>{STATE[issue.state]}</span>;
  // The longer states take a line of their own, so a narrow phone cuts neither them nor the number.
  const long = issue.state === 'not_planned' || issue.state === 'missing';
  return (
    <HeadlineRow
      icon={icon}
      group={group}
      title={issue.title}
      external
      href={issue.url}
      meta={
        long ? (
          <>
            <span className="block">{state}</span>
            <span className="block">{facts}</span>
          </>
        ) : (
          <>
            {state}
            {state ? ' · ' : null}
            {facts}
          </>
        )
      }
    />
  );
}

/** "Your feedback" (feedback.html, 7): what the reader has raised, each with its number, its state and its link. */
export function YourFeedbackView({ issuesOn }: { /** Feedback becomes a GitHub issue here. Without that a new note gets no number or link, so none is promised. */ issuesOn: boolean }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const load = useCallback(async () => {
    const device = deviceRaised();
    setLoaded((now) => ({ device, answer: now && now.answer !== 'failed' ? now.answer : 'waiting' }));
    let answer: Loaded['answer'] = 'failed';
    try {
      const numbers = device.map((issue) => issue.number).join(',');
      const res = await fetch(`/api/feedback/mine${numbers ? `?numbers=${numbers}` : ''}`, { cache: 'no-store', signal: AbortSignal.timeout(12_000) });
      const body = (await res.json()) as MineAnswer | { ok: false };
      if (res.ok && body.ok) answer = body;
    } catch {
      // Said on the page: the list this device kept still shows.
    }
    setLoaded({ device, answer });
  }, []);

  useEffect(() => {
    void load();
    const again = () => void load();
    window.addEventListener(FEEDBACK_POSTED_EVENT, again);
    return () => window.removeEventListener(FEEDBACK_POSTED_EVENT, again);
  }, [load]);

  const answer = loaded && typeof loaded.answer === 'object' ? loaded.answer : null;
  const failed = loaded?.answer === 'failed';
  const account = answer?.raised ?? [];
  const rows = withStates(joinRaised(loaded?.device ?? [], account), answer?.states ?? {});
  const settled = Boolean(answer) || failed;
  const open = rows.filter((row) => row.state === 'open').length;
  const allRead = rows.every((row) => row.state !== 'unread');
  const sent = rows.length >= RAISED_LIMIT ? `Newest ${rows.length}` : `${rows.length} sent`;
  const sub = rows.length ? (allRead ? `${sent}, ${open} open` : sent) : answer ? 'Nothing sent yet' : undefined;
  const onlyHere = rows.some((row) => !account.some((issue) => issue.url === row.url));

  return (
    <div className="mx-auto max-w-[720px] space-y-[12px]">
      <PageHeader title="Your feedback" sub={sub} backFallback="/" />

      {!settled && rows.length === 0 ? <SettingsLoading rows={3} label="Loading your feedback" /> : null}

      {failed ? (
        <>
          <Notice kind="trouble" headline="Your list could not be read." lines={rows.length ? ['Only what this device kept is shown.'] : undefined} />
          <Action quiet onClick={() => void load()}>
            Try again
          </Action>
        </>
      ) : answer && !answer.readAt && rows.length ? (
        <Notice kind="caution" headline="GitHub could not be read." lines={['Open or closed is not shown.', 'The links still work.']} />
      ) : null}

      {rows.length ? (
        <>
          <ListCard>
            {rows.map((issue) => (
              <IssueRow key={issue.url} issue={issue} />
            ))}
          </ListCard>
          <SendFeedback wide />
          {answer?.readAt ? (
            <SourceLine words={`${onlyHere ? 'Kept on this device, read' : 'Read'} from GitHub, ${timeOf(answer.readAt)}.`} href={howItWorks('feedback')} />
          ) : null}
        </>
      ) : answer ? (
        <section className="terminal-panel rounded-card">
          <EmptyState
            line="What should Lyra do next?"
            second={issuesOn ? 'Each thing you send shows here, with its number, its state and its link.' : undefined}
            action={<SendFeedback />}
            link={issuesOn ? { label: 'How it works', href: howItWorks('feedback') } : undefined}
          />
        </section>
      ) : null}
    </div>
  );
}
