'use client';

import { useLayoutEffect, useRef } from 'react';
import { ArrowUpRight, Loader2 } from 'lucide-react';
import { GitHubMark } from '@/components/GitHubMark';
import { Action, GroupLabel, ICON, Notice, TextAction } from '@/components/ScreenKit';
import { IssueCard, NextSteps } from '@/components/ScreenKitCards';
import { TakenOutNotice } from '@/components/feedback/TakenOutNotice';
import type { AskedFeedback } from '@/lib/feedback/asked';
import { issueText, plainWords, type FiledIssue } from '@/lib/feedback/issue';
import { useOwn } from '@/lib/feedback/own';
import { withoutPersonal } from '@/lib/feedback/personal';
import { afterPosting, notChecked, postFeedback, PUBLIC_LINES, troubleFrom, type Trouble } from '@/lib/feedback/post';
import { panelClass } from '@/lib/ui';

/** A post Ask has drawn for the reader to approve. The chat keeps it, so closing Ask never loses or repeats one. */
export interface FeedbackDraft extends AskedFeedback {
  repo: string;
  status: 'proposed' | 'posting' | 'trouble' | 'posted';
  trouble?: Trouble;
  issue?: FiledIssue;
}

export function OpenIssue({ issue }: { issue: FiledIssue }) {
  return (
    <div className="mt-[12px]">
      <Action quiet wide external href={issue.url}>
        <GitHubMark size={18} /> {`Open #${issue.number} on GitHub`} <ArrowUpRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
      </Action>
    </div>
  );
}

/**
 * Ask's feedback card (feedback.html, 8 and 8b): the exact post, that it is public, and one button that posts
 * it. Nothing goes to GitHub until "Post it" is pressed, and only these words, the kind and two labels go.
 * A link, an email address, a money amount and a ticker the reader holds or watches are taken out first,
 * each marked where it was, and the card says so. If the reader's tickers cannot be read, nothing is posted.
 */
export function AskFeedback({ draft, main, onChange, onDismiss, onChangeWords }: { draft: FeedbackDraft; main: boolean; onChange: (next: FeedbackDraft) => void; onDismiss: () => void; onChangeWords: () => void }) {
  const { type, message, repo, status, trouble } = draft;
  // The button that was pressed has changed, so focus goes to what came of it. Not when Ask is opened again.
  const outcome = useRef<HTMLDivElement>(null);
  const before = useRef(status);
  const { own, read: readOwn } = useOwn(status !== 'posted');
  /** The button was pressed and its post has not been sent yet: a second press starts nothing. */
  const pressed = useRef(false);
  const cleaned = withoutPersonal(plainWords(message), own?.tickers ?? []);
  // In the same step as the words arrive, so there is no moment when the reader sees them and focus is nowhere.
  useLayoutEffect(() => {
    if (before.current === 'posting' && status !== 'posting') outcome.current?.focus();
    before.current = status;
  }, [status]);
  if (status === 'posted') {
    return (
      <div ref={outcome} tabIndex={-1} className="space-y-2 outline-none">
        <GroupLabel>Next</GroupLabel>
        <NextSteps steps={[{ kind: 'go', label: 'Your feedback', icon: GitHubMark, href: '/feedback' }]} />
      </div>
    );
  }

  const posting = status === 'posting';
  const unsure = trouble?.why === 'unsure';
  const post = async () => {
    if (posting || pressed.current) return;
    pressed.current = true;
    try {
      // The button says Posting at once, as it always has, so focus can follow what comes of the press.
      onChange({ ...draft, status: 'posting', trouble: undefined });
      // Pressed before the reader's own tickers were read: if they change the post, nothing is sent. The card
      // goes back to how it was, now drawn with the marks, for the reader to read and press again.
      const mine = await readOwn();
      // Not read, so a ticker of theirs may still be in the words: nothing is sent. A post that may already be up keeps its own warning.
      if (!mine.read) return onChange(unsure ? draft : { ...draft, status: 'trouble', trouble: notChecked(mine.signedOut) });
      const words = withoutPersonal(plainWords(message), mine.tickers).words;
      if (words !== cleaned.words) return onChange(trouble?.why === 'unchecked' ? { ...draft, status: 'proposed', trouble: undefined } : draft);
      await sendIt(words);
    } finally {
      pressed.current = false;
    }
  };
  const sendIt = async (words: string) => {
    const answer = await postFeedback({ type, message: words, email: '', agreedPublic: true, from: 'ask' });
    if (answer.issue) {
      afterPosting(answer);
      onChange({ ...draft, status: 'posted', trouble: undefined, issue: answer.issue });
    } else {
      onChange({ ...draft, status: 'trouble', trouble: troubleFrom(answer, true) });
    }
  };

  return (
    <div className={`${panelClass} grid gap-[12px] p-[16px]`}>
      <IssueCard {...issueText(type, cleaned.words, 'ask')} />
      <TakenOutNotice takenOut={cleaned.takenOut} unchecked={own ? !own.read && trouble?.why !== 'unchecked' : false} signedOut={own?.signedOut} />
      <p className="text-sub text-ink-2">
        {PUBLIC_LINES.map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </p>
      {/* Under the post, beside the buttons: Ask scrolls to its end, so "Post it again" is never seen without it. */}
      {trouble ? (
        <div ref={outcome} tabIndex={-1} className="outline-none">
          <Notice kind={trouble.why === 'refused' || trouble.why === 'failed' ? 'trouble' : 'caution'} headline={trouble.headline} lines={trouble.lines} />
        </div>
      ) : null}
      {unsure ? (
        <Action wide quiet={!main} external href={`https://github.com/${repo}/issues`}>
          See the list on GitHub <ArrowUpRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
        </Action>
      ) : null}
      <div className="grid grid-cols-2 gap-[8px]">
        <Action quiet onClick={onDismiss} disabled={posting}>
          Not now
        </Action>
        <Action quiet={!main || unsure} onClick={() => void post()} disabled={posting}>
          {posting ? <Loader2 aria-hidden size={ICON.small} className="animate-spin" /> : null}
          {posting ? 'Posting' : unsure ? 'Post it again' : trouble ? 'Try again' : 'Post it'}
        </Action>
      </div>
      {posting ? null : (
        <div className="text-center">
          <TextAction label="Change the words" onClick={onChangeWords} />
        </div>
      )}
    </div>
  );
}
