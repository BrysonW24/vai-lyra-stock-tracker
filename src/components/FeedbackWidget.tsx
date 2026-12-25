'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, Mail } from 'lucide-react';
import { SUPPORT_EMAIL } from '@/app/support/rows';
import { GitHubMark } from '@/components/GitHubMark';
import { Action, GroupLabel, HeadlineFigure, ICON, Notice, TextAction } from '@/components/ScreenKit';
import { IssueCard } from '@/components/ScreenKitCards';
import { PostSteps } from '@/components/feedback/PostSteps';
import { TakenOutNotice } from '@/components/feedback/TakenOutNotice';
import { Segmented, Sheet, TextArea, TextField } from '@/components/ScreenKitForms';
import { readChannel, type Channel } from '@/lib/feedback/channel';
import { forgetDraft, keepDraft, readDraft } from '@/lib/feedback/draft';
import { firstWords, issueText, plainWords, type FeedbackType, type FiledIssue } from '@/lib/feedback/issue';
import { useOwn } from '@/lib/feedback/own';
import { withoutPersonal } from '@/lib/feedback/personal';
import { afterPosting, notChecked, postFeedback, PUBLIC_LINES, troubleFrom, type Trouble } from '@/lib/feedback/post';

/** As long as the server takes. */
const MOST_CHARACTERS = 4000;

const ASK: Record<FeedbackType, { name: string; label: string; placeholder: string }> = {
  idea: { name: 'Idea', label: 'What should change?', placeholder: 'What would make this more useful for you?' },
  bug: { name: 'Bug', label: 'What went wrong?', placeholder: 'The screen, and what you saw' },
  other: { name: 'Other', label: 'What would you like to say?', placeholder: 'Anything about Lyra' },
};
const KINDS = (Object.keys(ASK) as FeedbackType[]).map((value) => ({ value, label: ASK[value].name }));

/**
 * The feedback sheet (feedback.html, 5 and 6): the kind, the words, and what goes on GitHub.
 *
 * Where GitHub issues are switched on the issue is public, so the exact post builds beside the words (under
 * them on a phone) as they are typed, and only "Post it on GitHub" sends it. The request says it was seen, and the server files
 * nothing public without that. Afterwards the reader gets the issue's number and its link. Everywhere else
 * the sheet says nothing about GitHub and sends privately.
 *
 * A public post never carries a link, an email address, a money amount or a ticker the reader holds or
 * watches. They are taken out before the post is drawn, each marked where it was, and what is drawn is what
 * is sent. If the reader's tickers cannot be read, nothing is posted. A private send goes as typed.
 */
export function FeedbackWidget({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [type, setType] = useState<FeedbackType>('idea');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [wantsReply, setWantsReply] = useState(false);
  const [busy, setBusy] = useState(false);
  const [channel, setChannel] = useState<Channel>(null);
  const [posted, setPosted] = useState<(FiledIssue & { title: string; kind: string }) | null>(null);
  const [thanked, setThanked] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  /** The words changed since the trouble, so what would be posted is shown again. */
  const [changed, setChanged] = useState(false);
  const asked = useRef<Promise<Channel> | null>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const why = useId();
  /** The list is the page behind the sheet, so the sheet does not link to it. */
  const onYourFeedback = usePathname() === '/feedback';

  const askChannel = () => {
    const answer = readChannel();
    asked.current = answer;
    void answer.then(setChannel);
    return answer;
  };

  const publicHere = Boolean(channel?.publicRepo);
  /** The reader's own tickers, read each time the sheet opens on a copy that posts in public. Null until then. */
  const { own, read: readOwn } = useOwn(open && publicHere);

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
  // What a public post carries: the words with what is personal taken out and marked.
  const cleaned = withoutPersonal(words, own?.tickers ?? []);
  /** A mark can be longer than what it stands for, so a full box can pass what the server takes. */
  const tooLong = publicHere && cleaned.words.length > MOST_CHARACTERS;

  const send = async () => {
    if (!words || busy || tooLong) return;
    const shown = channel?.publicRepo ?? null;
    setBusy(true);
    try {
      // Send can be pressed before the answer is in, or after it failed. If this copy posts publicly, the
      // reader has not seen the post yet: show it and stop.
      const where = channel ?? (await asked.current) ?? (await askChannel());
      if (where?.publicRepo && !shown) return;
      const publicly = Boolean(shown);
      // The reader's own tickers come out before the post is shown. If they were still being read when the
      // button was pressed and they change the post, the reader has not seen it yet: show it and stop.
      const mine = publicly ? await readOwn() : null;
      // Not read, so a ticker of theirs may still be in the words: nothing is sent. A post that may already be up keeps its own warning.
      if (mine && !mine.read) {
        if (trouble?.why !== 'unsure') setTrouble(notChecked(mine.signedOut));
        return;
      }
      const posting = mine ? withoutPersonal(words, mine.tickers).words : message;
      if (mine && (posting !== cleaned.words || posting.length > MOST_CHARACTERS)) {
        setTrouble((now) => (now?.why === 'unchecked' ? null : now));
        return;
      }
      setTrouble(null);
      // Until the answer is in, no other page's sheet offers the same words again.
      forgetDraft();
      const answer = await postFeedback({ type, message: posting, email: publicly && !(where?.privateContact && wantsReply) ? '' : email, ...(publicly ? { agreedPublic: true } : {}) });
      if (publicly ? !answer.issue : !(answer.ok && answer.filed !== false)) {
        const next = troubleFrom(answer, publicly);
        setTrouble(next);
        if (next.why !== 'unsure') keepDraft({ type, message });
        setChanged(false);
        return;
      }
      if (answer.issue) {
        afterPosting(answer);
        setPosted({ ...answer.issue, kind: ASK[type].name, title: firstWords(posting) });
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
  const preview = issueText(type, cleaned.words);
  /** The post is drawn beside the words on a laptop, and under them on a phone. */
  const unread = own ? !own.read : false;
  const drawn = Boolean(publicRepo) && (!trouble || changed || unread);
  const full = `Shorten it to post it: with the marks it is past ${MOST_CHARACTERS.toLocaleString('en-AU')} characters.`;
  const waiting = busy ? (publicRepo ? 'This can take ten seconds.' : 'Sending.') : words ? (tooLong ? full : null) : publicRepo ? 'Write something to post it.' : 'Write your feedback above to send it.';
  const waits = waiting ? why : undefined;
  const publicLine = (
    <p className="text-sub text-ink-2">
      {PUBLIC_LINES.map((line) => (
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
    <Sheet open={open} title={posted ? 'Posted' : 'Send feedback'} onClose={close} wide={drawn && !posted && !thanked ? 'columns' : undefined}>
      {posted ? (
        <div ref={answerRef} tabIndex={-1} className="grid gap-[12px] outline-none">
          {/* feedback-v3.html, 3b: what it is, its number, its words, and where it stands. */}
          <HeadlineFigure label={posted.kind} value={`#${posted.number}`} note={<span className="[overflow-wrap:anywhere]">{posted.title}</span>} />
          <PostSteps steps={['Posted', 'Open now', 'Closed']} done={2} />
          <Action wide onClick={close}>
            Done
          </Action>
          <Action wide quiet external href={posted.url}>
            Open on GitHub <ArrowUpRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
          </Action>
          {onYourFeedback ? null : yours}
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
                  {words ? <TakenOutNotice takenOut={cleaned.takenOut} unchecked={unread && trouble?.why !== 'unchecked'} signedOut={own?.signedOut} /> : null}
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
