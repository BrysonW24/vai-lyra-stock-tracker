'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Action, EmptyState, ListCard, Notice, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { SettingsLoading } from '@/components/account/SettingsLoading';
import { IssueRow } from '@/components/feedback/IssueRow';
import { RemoveSheet } from '@/components/feedback/RemoveSheet';
import { SendFeedback } from '@/components/feedback/SendFeedback';
import { FEEDBACK_POSTED_EVENT, deviceRaised } from '@/lib/feedback/device';
import { RAISED_LIMIT, joinRaised, withStates, type MineAnswer, type RaisedIssue, type RaisedRow } from '@/lib/feedback/raised';
import { howItWorks } from '@/lib/how-it-works-links';

/** The rows this browser kept show at once, and the answer adds the account's rows and every state. */
type Loaded = { device: RaisedIssue[]; answer: MineAnswer | 'waiting' | 'failed' };

const timeOf = (at: string) => new Date(at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '');

/** "Your feedback" (feedback.html, 7): what the reader has raised, each with its number, its state and its link. */
export function YourFeedbackView({ issuesOn }: { /** Feedback becomes a GitHub issue here. Without that a new note gets no number or link, so none is promised. */ issuesOn: boolean }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [asking, setAsking] = useState<RaisedRow | null>(null);
  const [removed, setRemoved] = useState<readonly RaisedRow[]>([]);
  const noteRef = useRef<HTMLDivElement>(null);
  // The button that opened the sheet has gone with its row, so the note takes the keyboard's place.
  useEffect(() => {
    if (removed.length) noteRef.current?.focus();
  }, [removed]);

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
  // A list asked for before a removal still holds the row, so what was removed is left out here too.
  const rows = withStates(joinRaised(loaded?.device ?? [], account), answer?.states ?? {}).filter((row) => !removed.some((gone) => gone.url === row.url));
  const settled = Boolean(answer) || failed;
  const open = rows.filter((row) => row.state === 'open').length;
  const allRead = rows.every((row) => row.state !== 'unread');
  // What is here, not what was sent: once a row is removed Lyra no longer knows.
  const here = rows.length >= RAISED_LIMIT ? `Newest ${rows.length} here` : `${rows.length} here`;
  const sub = rows.length ? (allRead ? `${here}, ${open} open` : here) : answer ? 'Nothing here yet' : undefined;
  const onAccount = (row: RaisedIssue) => account.some((issue) => issue.url === row.url);
  const onlyHere = rows.filter((row) => !onAccount(row)).length;
  const kept = !onlyHere ? 'Read' : onlyHere === rows.length ? 'Kept on this device, read' : `${onlyHere} kept on this device only, all read`;
  const last = removed.at(-1);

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

      {last ? (
        <div ref={noteRef} tabIndex={-1} className="outline-none">
          {last.state === 'missing' ? (
            <Notice headline="Removed from this list." />
          ) : (
            <Notice headline="Removed from this list." lines={[`#${last.number} is still on GitHub.`]} link={{ label: `Open #${last.number}`, href: last.url, external: true }} />
          )}
        </div>
      ) : null}

      {rows.length ? (
        <>
          <ListCard>
            {rows.map((issue) => (
              <IssueRow key={issue.url} issue={issue} onRemove={() => setAsking(issue)} />
            ))}
          </ListCard>
          <SendFeedback wide />
          {answer?.readAt ? (
            <SourceLine words={`${kept} from GitHub, ${timeOf(answer.readAt)}.`} href={howItWorks('feedback')} />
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

      {asking ? (
        <RemoveSheet
          key={asking.url}
          issue={asking}
          onAccount={onAccount(asking)}
          onClose={() => setAsking(null)}
          onRemoved={() => {
            setAsking(null);
            setRemoved((before) => [...before, asking]);
            // A full list has older ones behind it: read again, so the count is not short.
            if (rows.length >= RAISED_LIMIT) void load();
          }}
        />
      ) : null}
    </div>
  );
}
