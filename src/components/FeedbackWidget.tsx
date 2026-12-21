'use client';

import { useEffect, useRef, useState } from 'react';
import { containFocus, registerDialog } from '@/lib/focus-trap';
import { MessageSquarePlus, X, Loader2, Check, Lightbulb, ArrowRight, Globe } from 'lucide-react';
import { Action, GroupLabel, ICON, Notice, Tag } from '@/components/ScreenKit';
import { MessagePreview } from '@/components/ScreenKitCards';
import { Sentences } from '@/components/Sentences';
import { keepOnDevice } from '@/lib/feedback/device';
import { issueText, type FeedbackType, type FiledIssue } from '@/lib/feedback/issue';
import type { RaisedIssue } from '@/lib/feedback/raised';

type Status = 'idle' | 'sending' | 'sent' | 'notfiled' | 'error';

/** Where feedback goes on this copy of Lyra, from GET /api/feedback. Null when it could not be read. */
type Channel = { publicRepo: string | null; privateContact: boolean } | null;

async function readChannel(): Promise<Channel> {
  try {
    const res = await fetch('/api/feedback', { cache: 'no-store', signal: AbortSignal.timeout(5_000) });
    const data = (await res.json()) as { publicRepo?: unknown; privateContact?: unknown };
    return { publicRepo: typeof data.publicRepo === 'string' ? data.publicRepo : null, privateContact: data.privateContact === true };
  } catch {
    return null;
  }
}

interface FeedbackWidgetProps {
  /**
   * Controlled open state. When provided, the widget renders NO launcher of its own -
   * the parent (e.g. the dual launcher) owns opening it. Omit for the standalone
   * floating-button behaviour.
   */
  open?: boolean;
  onClose?: () => void;
}

/**
 * In-app feedback - a quick sheet. One box, one tap, send. Posts to /api/feedback
 * (which files a GitHub issue when configured) so users who have never touched GitHub
 * can still get their ideas onto the board. Renders its own floating launcher when
 * uncontrolled; when the parent passes `open`, it's a pure sheet with no launcher.
 *
 * Where GitHub issues are switched on, the issue is public, so Send becomes two steps: the reader
 * sees the exact post first, and only then posts it. The request says they saw it, and the server
 * files nothing public without that. Afterwards they get the issue's number and its link.
 */
export function FeedbackWidget({ open: controlledOpen, onClose }: FeedbackWidgetProps = {}) {
  const isControlled = controlledOpen !== undefined;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = isControlled ? controlledOpen : internalOpen;
  const [type, setType] = useState<FeedbackType>('idea');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [channel, setChannel] = useState<Channel>(null);
  const [reviewing, setReviewing] = useState(false);
  const [issue, setIssue] = useState<FiledIssue | null>(null);
  /** Why the public post did not go up. The words stay in the box. */
  const [trouble, setTrouble] = useState<{ headline: string; unsure: boolean } | null>(null);
  const asked = useRef<Promise<Channel> | null>(null);
  const stepRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<() => void>(() => {});

  const close = () => {
    if (isControlled) onClose?.();
    else setInternalOpen(false);
    // A post still on its way keeps its hold on the button, so closing and opening cannot post it twice.
    setStatus((now) => (reviewing && now === 'sending' ? now : 'idle'));
    setReviewing(false);
    setIssue(null);
    setTrouble(null);
  };
  closeRef.current = close;

  const askChannel = () => {
    const answer = readChannel();
    asked.current = answer;
    void answer.then(setChannel);
    return answer;
  };

  useEffect(() => {
    if (open) void askChannel();
  }, [open]);

  // Each step replaces the button that was pressed, so focus goes to the new step, not to the page behind.
  useEffect(() => {
    if (reviewing || issue) stepRef.current?.focus();
  }, [reviewing, issue]);

  // Same dialog contract as every drawer: focus in + restore, dialog-stack
  // registration, page scroll lock, Esc to close, Tab contained in the sheet.
  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();
    const unregister = sheetRef.current ? registerDialog(sheetRef.current) : undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
      containFocus(sheetRef.current, e);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      unregister?.();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [open]);

  const submit = async () => {
    if (!message.trim() || status === 'sending') return;
    setStatus('sending');
    // Send can be pressed before the answer is in, or after it failed: never send without knowing.
    const where = (await asked.current) ?? (await askChannel());
    if (where?.publicRepo) {
      setStatus('idle');
      setReviewing(true);
      return;
    }
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, message, email }),
      });
      const data = (await res.json()) as { ok?: boolean; filed?: boolean };
      if (data.ok && data.filed === false) {
        // Received but not put on the board: keep the words so it can be sent again.
        setStatus('notfiled');
      } else if (data.ok) {
        setStatus('sent');
        setMessage('');
        setEmail('');
        window.setTimeout(close, 1900);
      } else {
        setStatus('error');
      }
    } catch {
      setStatus('error');
    }
  };

  const post = async () => {
    if (!message.trim() || status === 'sending') return;
    setStatus('sending');
    setTrouble(null);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, message, email: channel?.privateContact ? email : '', agreedPublic: true }),
      });
      const data = (await res.json()) as { issue?: FiledIssue | null; keep?: RaisedIssue | null; error?: string; unsure?: boolean };
      if (data.issue) {
        if (data.keep) keepOnDevice(data.keep);
        setIssue(data.issue);
        setReviewing(false);
        setMessage('');
        setEmail('');
      } else {
        setTrouble({ headline: data.error ?? 'Nothing was posted.', unsure: data.unsure === true });
      }
    } catch {
      setTrouble({ headline: "The connection dropped, so Lyra can't tell whether it was posted.", unsure: true });
    }
    setStatus('idle');
  };

  const publicRepo = channel?.publicRepo ?? null;
  const preview = issueText(type, message);

  return (
    <>
      {!isControlled && (
        <button
          type="button"
          onClick={() => setInternalOpen(true)}
          aria-label="Send feedback"
          className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-[max(0.75rem,env(safe-area-inset-right))] z-40 inline-flex items-center gap-1.5 rounded-full border border-line bg-chrome/80 px-3 py-2 text-xs font-semibold text-ink-title shadow-[0_12px_34px_-12px_rgba(0,0,0,0.85)] backdrop-blur-xl transition hover:-translate-y-0.5 hover:border-accent-border xl:bottom-4"
        >
          <MessageSquarePlus size={15} className="text-accent" /> Feedback
        </button>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ground/70 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:items-center"
          onClick={close}
        >
          <div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-label="Send feedback"
            className="max-h-[85dvh] w-full max-w-sm overflow-y-auto overflow-x-hidden rounded-panel border border-line-strong bg-panel-deep shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-ink/25 to-transparent" />
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="text-sm font-semibold text-ink">Suggest a feature or report a bug</p>
              <button ref={closeBtnRef} type="button" onClick={close} aria-label="Close" className="text-ink-3 transition hover:text-ink">
                <X size={16} />
              </button>
            </div>

            {issue ? (
              <div ref={stepRef} tabIndex={-1} data-step="posted" className="space-y-3 p-4 outline-none">
                <Notice kind="good" icon={Check} headline={`Posted as issue #${issue.number}.`} lines={['Replies and changes show on its page.']} />
                <Action wide external href={issue.url}>
                  Open #{issue.number} on GitHub
                </Action>
                <Action wide quiet onClick={close}>
                  Done
                </Action>
              </div>
            ) : reviewing ? (
              <div ref={stepRef} tabIndex={-1} data-step="review" className="space-y-3 p-4 outline-none">
                <Notice
                  icon={Globe}
                  headline="This will be public on GitHub."
                  lines={['Anyone can read it.', 'Leave out anything private, such as your email or what you hold.']}
                />
                <GroupLabel>What will be posted</GroupLabel>
                <MessagePreview label="What will be posted">
                  <span className="[overflow-wrap:anywhere]">
                    <b>{preview.title}</b>
                    {'\n\n'}
                    {preview.words}
                    {'\n\n'}
                    <span className="text-xs text-ink-3">{preview.footer}</span>
                  </span>
                </MessagePreview>
                <p className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
                  Labels
                  {preview.labels.map((label) => (
                    <Tag key={label} kind="muted">
                      {label}
                    </Tag>
                  ))}
                </p>
                <p className="text-xs text-ink-3">
                  <Sentences
                    plain
                    headline="Nothing else is posted."
                    lines={['It goes up from the account that runs Lyra, not under your name.', channel?.privateContact && email.trim() ? 'Your email stays private, for a reply.' : null]}
                  />
                </p>
                {trouble && (
                  <Notice
                    kind="trouble"
                    headline={trouble.headline}
                    lines={trouble.unsure ? ['Your words are still here.', 'Check the list on GitHub before you post it again.'] : ['Your words are still here.']}
                  />
                )}
                {trouble?.unsure && publicRepo && (
                  <Action wide quiet external href={`https://github.com/${publicRepo}/issues`}>
                    See the list on GitHub
                  </Action>
                )}
                <Action wide onClick={() => void post()} disabled={status === 'sending'}>
                  {status === 'sending' ? <Loader2 aria-label="Posting" size={ICON.small} className="animate-spin" /> : 'Post on GitHub'}
                </Action>
                <Action
                  wide
                  quiet
                  disabled={status === 'sending'}
                  onClick={() => {
                    setTrouble(null);
                    setReviewing(false);
                  }}
                >
                  Change it
                </Action>
              </div>
            ) : status === 'sent' ? (
              <div className="flex flex-col items-center gap-2 px-4 py-9 text-center">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-positive-tint text-positive">
                  <Check size={22} />
                </span>
                <p className="text-sm font-semibold text-ink">Thanks - we got it.</p>
                <p className="text-[11px] text-ink-3">It goes straight onto our board.</p>
              </div>
            ) : (
              <div className="space-y-3 p-4">
                <div className="flex gap-1.5">
                  {(
                    [
                      ['idea', 'Idea'],
                      ['bug', 'Bug'],
                      ['other', 'Other'],
                    ] as const
                  ).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setType(v)}
                      className={`flex-1 rounded-cell border px-2 py-1.5 text-xs font-semibold transition ${
                        type === v
                          ? 'border-accent bg-accent-tint text-accent'
                          : 'border-line-strong bg-panel text-ink-2 hover:border-line-hair'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {type === 'idea' && (
                  <a
                    href="/whats-new?tab=ideas"
                    onClick={close}
                    className="flex items-center justify-between gap-2 rounded-cell border border-positive/40 bg-positive-tint px-3 py-2 text-[12px] font-medium text-positive transition hover:bg-positive/15"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Lightbulb size={13} /> Post it on the Ideas board so others can vote
                    </span>
                    <ArrowRight size={13} className="shrink-0" />
                  </a>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-ink-2">Your feedback</span>
                  <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    rows={4}
                    placeholder="What would make this more useful for you?"
                    className="w-full resize-none rounded-cell border border-line-strong bg-panel px-3 py-2 text-base leading-snug text-ink-title placeholder:text-ink-dim outline-none focus:border-blue-focus/60 sm:text-[13px]"
                  />
                </label>
                {/* Public posting is said before a word is written, not only on the next step. */}
                {publicRepo && (
                  <p className="text-xs text-ink-3">
                    <Sentences plain headline="This becomes a public issue on GitHub." lines={['You see exactly what is posted first.']} />
                  </p>
                )}
                {/* With issues on and no private channel, an address typed here would reach nobody. */}
                {(!publicRepo || channel?.privateContact) && (
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-ink-2">Email, only if you want a reply (optional)</span>
                    <input
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="h-11 w-full rounded-cell border border-line-strong bg-panel px-3 text-base text-ink-title placeholder:text-ink-dim outline-none focus:border-blue-focus/60 sm:h-9 sm:text-[13px]"
                    />
                  </label>
                )}

                {status === 'error' && <p className="text-[11px] text-negative">Something went wrong - please try again.</p>}
                {status === 'notfiled' && <p className="text-[11px] text-negative">It was not filed on our board - please try again.</p>}

                {/* Send waits for a message; it says so in words and stays reachable by keyboard. */}
                {!message.trim() && (
                  <p id="feedback-send-why" className="text-xs text-ink-3">
                    Write your feedback above to send it.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (message.trim()) void submit();
                  }}
                  aria-disabled={!message.trim()}
                  aria-describedby={!message.trim() ? 'feedback-send-why' : undefined}
                  disabled={status === 'sending'}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-cell border border-accent bg-accent-tint px-4 py-2.5 text-sm font-semibold uppercase tracking-[0.12em] text-accent transition hover:bg-accent-tint disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                >
                  {status === 'sending' ? <Loader2 size={14} className="animate-spin" /> : publicRepo ? 'See what will be posted' : 'Send feedback'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
