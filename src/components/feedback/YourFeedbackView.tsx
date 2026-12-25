'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { Action, EmptyState, HeadlineFigure, ListCard, Notice, SourceLine, TextAction } from '@/components/ScreenKit';
import { ChartKeys, SplitBar } from '@/components/ScreenKitCharts';
import { PageHeader } from '@/components/ScreenKitForms';
import { SettingsLoading } from '@/components/account/SettingsLoading';
import { FeedbackWidget } from '@/components/FeedbackWidget';
import { IssueRow } from '@/components/feedback/IssueRow';
import { PostSheet } from '@/components/feedback/PostSheet';
import { PostSteps } from '@/components/feedback/PostSteps';
import { RemoveSheet } from '@/components/feedback/RemoveSheet';
import { SendFeedback } from '@/components/feedback/SendFeedback';
import { FEEDBACK_POSTED_EVENT, deviceRaised } from '@/lib/feedback/device';
import { RAISED_LIMIT, joinRaised, withStates, type MineAnswer, type RaisedIssue, type RaisedRow } from '@/lib/feedback/raised';
import { howItWorks } from '@/lib/how-it-works-links';

/** The rows this browser kept show at once, and the answer adds the account's rows and every state. */
type Loaded = { device: RaisedIssue[]; answer: MineAnswer | 'waiting' | 'failed' };

const timeOf = (at: string) => new Date(at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '');

/**
 * "Your feedback" (feedback-v3.html): what the reader has raised, each with its number and its state. Send
 * feedback is the one main action, in the first card beside the count; a row opens its post in Lyra, where
 * Open on GitHub and Remove from this list are. On a laptop the list sits beside the count.
 */
export function YourFeedbackView({ issuesOn }: { /** Feedback becomes a GitHub issue here. Without that a new note gets no number or link, so none is promised. */ issuesOn: boolean }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [opened, setOpened] = useState<RaisedRow | null>(null);
  // One send sheet for the page, at its root. A post changes the list at once, and the card its button sits in
  // is redrawn or replaced then: a sheet living in that card would close before "Posted" was read.
  const [sending, setSending] = useState(false);
  const send = useCallback(() => setSending(true), []);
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
  const closed = rows.filter((row) => row.state === 'closed' || row.state === 'not_planned').length;
  // A state that is not known is never counted as open or closed, so the count and its bar are not drawn then.
  const allRead = rows.length > 0 && rows.every((row) => row.state !== 'unread');
  // What is here, not what was sent: once a row is removed Lyra no longer knows.
  const here = rows.length >= RAISED_LIMIT ? `Newest ${rows.length} here` : `${rows.length} here`;
  const sub = rows.length ? here : answer ? 'Nothing here yet' : undefined;
  const onAccount = (row: RaisedIssue) => account.some((issue) => issue.url === row.url);
  const onlyHere = rows.filter((row) => !onAccount(row)).length;
  const kept = !onlyHere ? 'Read' : onlyHere === rows.length ? 'Kept on this device, read' : `${onlyHere} kept on this device only, all read`;
  const last = removed.at(-1);

  const count = allRead ? (
    <section aria-label="What you have sent" data-feedback-count className="terminal-panel grid gap-[12px] rounded-card p-[16px] lg:order-2">
      <HeadlineFigure label="What you have sent" value={String(open)} unit="open" />
      {open + closed > 0 ? (
        <div className="grid gap-[8px]">
          <SplitBar
            label={`${open} open, ${closed} closed`}
            parts={[
              { name: 'Open', share: open, tone: 0 },
              { name: 'Closed', share: closed, tone: 'other' },
            ]}
          />
          <ChartKeys
            label="Open and closed"
            keys={[
              { name: 'Open', value: String(open), slot: 0 },
              { name: 'Closed', value: String(closed), slot: 'other' },
            ]}
          />
        </div>
      ) : null}
      <SendFeedback wide onOpen={send} />
    </section>
  ) : null;

  return (
    <div className={`mx-auto max-w-[720px] space-y-[12px] ${count ? 'lg:max-w-[1160px]' : ''}`}>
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
        <div className={count ? 'grid gap-[12px] lg:grid-cols-[3fr_2fr] lg:items-start lg:gap-[16px]' : 'grid gap-[12px]'}>
          {count}
          <div className="grid min-w-0 gap-[12px] lg:order-1">
            <ListCard>
              {rows.map((issue) => (
                <IssueRow key={issue.url} issue={issue} onOpen={() => setOpened(issue)} />
              ))}
            </ListCard>
            {/* With no count card (GitHub or the list could not be read) the button sits under the rows. */}
            {count ? null : <SendFeedback wide onOpen={send} />}
            {answer?.readAt ? (
              <SourceLine words={`${kept} from GitHub, ${timeOf(answer.readAt)}`} href={howItWorks('feedback')} />
            ) : null}
          </div>
        </div>
      ) : answer ? (
        <>
          <section className="terminal-panel rounded-card">
            <EmptyState icon={Lightbulb} group="practice" line="What should Lyra do next?" action={<SendFeedback onOpen={send} />} />
            {/* Only where a post gets a number and a state: elsewhere nothing is promised. */}
            {issuesOn ? (
              <div className="px-[16px] pb-[16px]">
                <PostSteps steps={['You post it', 'It is open', 'It is closed']} done={0} />
              </div>
            ) : null}
          </section>
          {issuesOn ? <TextAction label="How it works" href={howItWorks('feedback')} /> : null}
        </>
      ) : null}

      <FeedbackWidget open={sending} onClose={() => setSending(false)} />

      {opened ? (
        <PostSheet
          key={opened.url}
          issue={opened}
          onClose={() => setOpened(null)}
          onRemove={() => {
            // One sheet at a time: the post closes and the question takes its place.
            setOpened(null);
            setAsking(opened);
          }}
        />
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
