'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, Mail } from 'lucide-react';
import { SUPPORT_EMAIL } from '@/app/support/rows';
import { GitHubMark } from '@/components/GitHubMark';
import { Action, GroupLabel, HeadlineFigure, ICON, Notice, Tag, TextAction } from '@/components/ScreenKit';
import { IssueCard } from '@/components/ScreenKitCards';
import { Segmented, Sheet, TextArea, TextField } from '@/components/ScreenKitForms';
import { readChannel, type Channel } from '@/lib/feedback/channel';
import { FEEDBACK_POSTED_EVENT, keepOnDevice, putFeedbackCardAway } from '@/lib/feedback/device';
import { forgetDraft, keepDraft, readDraft } from '@/lib/feedback/draft';
import { firstWords, issueText, plainWords, type FeedbackType, type FiledIssue } from '@/lib/feedback/issue';
import type { RaisedIssue } from '@/lib/feedback/raised';

type Answer = {
  ok?: boolean;
  filed?: boolean;
  issue?: FiledIssue | null;
  keep?: RaisedIssue | null;
  unsure?: boolean;
  limit?: 'minute' | 'day' | 'everyone';
};

/** Why it did not go up. The words stay in the box. */
type Trouble = { why: 'refused' | 'unsure' | 'limit' | 'failed'; headline: string; lines: string[] };

const KEPT = 'Your words are still here.';
const PUBLIC = ['Public on GitHub, and it stays there.', 'Lyra does not add your name.'];
/** As long as the server takes. */
const MOST_CHARACTERS = 4000;

const ASK: Record<FeedbackType, { name: string; label: string; placeholder: string }> = {
  idea: { name: 'Idea', label: 'What should change?', placeholder: 'What would make this more useful for you?' },
  bug: { name: 'Bug', label: 'What went wrong?', placeholder: 'The screen, and what you saw' },
  other: { name: 'Other', label: 'What would you like to say?', placeholder: 'Anything about Lyra' },
};
const KINDS = (Object.keys(ASK) as FeedbackType[]).map((value) => ({ value, label: ASK[value].name }));

const UNSURE: Trouble = { why: 'unsure', headline: 'GitHub did not answer.', lines: ['Lyra cannot tell whether it was posted.', KEPT] };

function troubleFrom(answer: Answer, publicly: boolean): Trouble {
  if (answer.limit) {
    const headline = { minute: 'That is five in a minute.', day: 'That is 20 today.', everyone: 'Lyra has posted as many as it can today.' }[answer.limit];
    return { why: 'limit', headline, lines: [KEPT, `${publicly ? 'Post' : 'Send'} it ${answer.limit === 'minute' ? 'in a minute' : 'tomorrow'}.`] };
  }
  if (publicly && answer.unsure) return UNSURE;
  if (publicly && answer.issue === null) return { why: 'refused', headline: 'GitHub did not take it.', lines: ['Nothing was posted.', KEPT] };
  if (answer.ok) return { why: 'failed', headline: 'It was not filed on our board.', lines: [KEPT, 'Please try again.'] };
  return { why: 'failed', headline: 'Something went wrong.', lines: [KEPT, 'Please try again.'] };
}

/**
 * The feedback sheet (feedback.html, 5 and 6): the kind, the words, and what goes on GitHub.
 *
 * Where GitHub issues are switched on the issue is public, so the exact post builds beside the words (under
 * them on a phone) as they are typed, and only "Post it on GitHub" sends it. The request says it was seen, and the server files
 * nothing public without that. Afterwards the reader gets the issue's number and its link. Everywhere else
 * the sheet says nothing about GitHub and sends privately.
 */
export function FeedbackWidget({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [type, setType] = useState<FeedbackType>('idea');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [wantsReply, setWantsReply] = useState(false);
  const [busy, setBusy] = useState(false);
  const [channel, setChannel] = useState<Channel>(null);
  const [posted, setPosted] = useState<(FiledIssue & { title: string }) | null>(null);
  const [thanked, setThanked] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  /** The words changed since the trouble, so what would be posted is shown again. */
  const [changed, setChanged] = useState(false);
  const asked = useRef<Promise<Channel> | null>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const why = useId();

  const askChannel = () => {
    const answer = readChannel();
    asked.current = answer;
    void answer.then(setChannel);
    return answer;
  };

  /** A post is on its way or may have gone up, so this box keeps its own words. */
  const holdsWords = useRef(false);
  holdsWords.current = busy || trouble?.why === 'unsure';

  useEffect(() => {
    if (!open) return;
    void askChannel();
    // No draft means the words were posted, perhaps from the other box on this page, so they go from here too.
    const draft = readDraft();
    if (!draft.message && holdsWords.current) return;
    setType(draft.type);
    setMessage(draft.message);
  }, [open]);

  // The button that was pressed is gone, so focus goes to the answer, not to the page behind. That also brings
  // it into view: on a small phone "Post it again" must never be on screen without the warning above it.
  useEffect(() => {
    if (open && (posted || thanked || trouble)) answerRef.current?.focus();
  }, [open, posted, thanked, trouble]);

  const close = () => {
    onClose();
    setPosted(null);
    setThanked(false);
    // A post that may have gone up is still worth checking for when the sheet opens again.
    setTrouble((now) => (now?.why === 'unsure' ? now : null));
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (!thanked) return;
    const timer = window.setTimeout(() => closeRef.current(), 1900);
    return () => window.clearTimeout(timer);
  }, [thanked]);

  const edit = (change: { type?: FeedbackType; message?: string }) => {
    keepDraft({ type, message, ...change });
    if (change.type) setType(change.type);
    if (change.message !== undefined) setMessage(change.message);
    setChanged(true);
    setTrouble((now) => (now?.why === 'unsure' ? now : null));
  };

  const words = plainWords(message);

  const send = async () => {
    if (!words || busy) return;
    const shown = channel?.publicRepo ?? null;
    setBusy(true);
    try {
      // Send can be pressed before the answer is in, or after it failed. If this copy posts publicly, the
      // reader has not seen the post yet: show it and stop.
      const where = channel ?? (await asked.current) ?? (await askChannel());
      if (where?.publicRepo && !shown) return;
      setTrouble(null);
      // Until the answer is in, no other page's sheet offers the same words again.
      forgetDraft();
      const publicly = Boolean(shown);
      let answer: Answer;
      try {
        const res = await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type, message, email: publicly && !(where?.privateContact && wantsReply) ? '' : email, ...(publicly ? { agreedPublic: true } : {}) }),
        });
        answer = (await res.json()) as Answer;
      } catch {
        // The connection dropped, so a public post may have gone up.
        answer = { unsure: true };
      }
      if (publicly ? !answer.issue : !(answer.ok && answer.filed !== false)) {
        const next = troubleFrom(answer, publicly);
        setTrouble(next);
        if (next.why !== 'unsure') keepDraft({ type, message });
        setChanged(false);
        return;
      }
      if (answer.issue) {
        if (answer.keep) keepOnDevice(answer.keep);
        putFeedbackCardAway();
        setPosted({ ...answer.issue, title: `${ASK[type].name}: ${firstWords(message)}` });
        window.dispatchEvent(new Event(FEEDBACK_POSTED_EVENT));
      } else {
        setThanked(true);
      }
      setMessage('');
      setEmail('');
      setWantsReply(false);
    } finally {
      setBusy(false);
    }
  };

  const publicRepo = channel?.publicRepo ?? null;
  const preview = issueText(type, message);
  /** The post is drawn beside the words on a laptop, and under them on a phone. */
  const drawn = Boolean(publicRepo) && (!trouble || changed);
  const waiting = busy ? (publicRepo ? 'This can take ten seconds.' : 'Sending.') : words ? null : publicRepo ? 'Write something to post it.' : 'Write your feedback above to send it.';
  const waits = waiting ? why : undefined;
  const publicLine = (
    <p className="text-sub text-ink-2">
      {PUBLIC.map((line) => (
        <span key={line} className="block">
          {line}
        </span>
      ))}
    </p>
  );
  // A link inside the sheet leaves it, so the sheet closes behind it.
  const yours = (
    <div onClick={close}>
      <Action wide quiet href="/feedback">
        Your feedback
      </Action>
    </div>
  );

  return (
    <Sheet open={open} title={posted ? 'Posted on GitHub' : 'Send feedback'} onClose={close} wide={drawn && !posted && !thanked ? 'columns' : undefined}>
      {posted ? (
        <div ref={answerRef} tabIndex={-1} className="grid gap-[12px] outline-none">
          <div className="flex items-center gap-[12px]">
            <GitHubMark size={44} className="shrink-0 text-ink" />
            <div className="min-w-0 flex-1">
              <HeadlineFigure value={`#${posted.number}`} />
            </div>
            <Tag kind="good">Open</Tag>
          </div>
          <p className="text-body font-semibold text-ink [overflow-wrap:anywhere]">{posted.title}</p>
          <Action wide external href={posted.url}>
            Open on GitHub <ArrowUpRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
          </Action>
          {yours}
          <p className="text-center text-xs text-ink-3">You can read it without a GitHub account.</p>
        </div>
      ) : thanked ? (
        <div ref={answerRef} tabIndex={-1} className="outline-none">
          <Notice kind="good" headline="Thanks - we got it." lines={['It reached the people who run Lyra.']} />
        </div>
      ) : (
        <div className="grid gap-[12px]">
          {trouble ? (
            <div ref={answerRef} tabIndex={-1} className="scroll-mt-[72px] outline-none">
              <Notice kind={trouble.why === 'refused' || trouble.why === 'failed' ? 'trouble' : 'caution'} headline={trouble.headline} lines={trouble.lines} />
            </div>
          ) : null}
          <div className={`grid gap-[12px] ${drawn ? 'md:grid-cols-2 md:items-start md:gap-[24px]' : ''}`}>
            <div className="grid min-w-0 gap-[12px]">
              <Segmented label="What it is" value={type} onChange={(next) => !busy && edit({ type: next })} options={KINDS} />
              <TextArea
                label={ASK[type].label}
                placeholder={ASK[type].placeholder}
                value={message}
                onChange={(next) => edit({ message: next })}
                // The browser cuts a longer paste without a word, so the box says it is full.
                hint={message.length >= MOST_CHARACTERS ? `The box is full at ${MOST_CHARACTERS.toLocaleString('en-AU')} characters, and anything past that is left out.` : undefined}
                input={{ maxLength: MOST_CHARACTERS, readOnly: busy }}
              />
              {/* With issues on and no private channel, an address typed here would reach nobody. */}
              {publicRepo && channel?.privateContact && !wantsReply && !trouble ? (
                <TextAction label="Add an email for a reply (not posted)" onClick={() => setWantsReply(true)} />
              ) : !publicRepo || (channel?.privateContact && wantsReply) ? (
                <TextField
                  type="email"
                  inputMode="email"
                  label="Email, only if you want a reply (optional)"
                  hint={publicRepo ? 'It is not posted.' : undefined}
                  placeholder="you@example.com"
                  value={email}
                  onChange={setEmail}
                  input={{ autoComplete: 'email' }}
                />
              ) : null}
            </div>
            <div className="grid min-w-0 gap-[12px]">
              {drawn ? (
                <>
                  <GroupLabel>What goes on GitHub</GroupLabel>
                  <IssueCard {...(words ? preview : {})} />
                  {busy ? null : publicLine}
                </>
              ) : null}

              {trouble?.why === 'unsure' && publicRepo ? (
                <>
                  <Action wide external href={`https://github.com/${publicRepo}/issues`}>
                    See the list on GitHub <ArrowUpRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
                  </Action>
                  <Action wide quiet waits={waits} onClick={() => void send()}>
                    Post it again
                  </Action>
                </>
              ) : (
                <Action wide waits={waits} onClick={() => void send()}>
                  {busy ? (
                    publicRepo ? 'Posting' : 'Sending'
                  ) : trouble ? (
                    'Try again'
                  ) : publicRepo ? (
                    <>
                      <GitHubMark size={18} /> Post it on GitHub
                    </>
                  ) : (
                    'Send feedback'
                  )}
                </Action>
              )}
              {waiting ? (
                <p id={why} className="text-center text-xs text-ink-3">
                  {waiting}
                </p>
              ) : null}
              {trouble?.why === 'refused' ? (
                <Action wide quiet external href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Lyra feedback')}&body=${encodeURIComponent(message)}`}>
                  <Mail aria-hidden size={ICON.small} strokeWidth={ICON.stroke} /> Email it instead
                </Action>
              ) : null}
              {trouble?.why === 'limit' && publicRepo ? yours : null}
              {trouble?.why === 'refused' ? publicLine : null}
            </div>
          </div>
        </div>
      )}
    </Sheet>
  );
}
