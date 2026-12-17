'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Briefcase, ChevronLeft, DoorOpen, Mail, Send, ShieldCheck, type LucideIcon } from 'lucide-react';
import { Action, IconTile, Notice, type TileGroup } from '@/components/ScreenKit';
import { ChoiceList, StepHeader, TextField } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { BRIEFING_NOT_YET, BRIEFING_WHEN } from '@/lib/briefing-schedule';
import { MAX_HOLDINGS, SUBSCRIBE_TOPICS, normaliseHoldings, type SubscribeChannel, type SubscribeTopic } from '@/lib/subscribe';

interface SubscribeFormProps {
  telegram: boolean;
  email: boolean;
  /** Whether the briefing is being sent now; false promises no time. */
  live?: boolean;
}

/** Where the reader is: the opening, one of the three questions, or the email-only "tell me when it starts". */
type Screen = 'opening' | 'holdings' | 'topics' | 'channel' | 'launch';

type Stage =
  | { kind: 'form' }
  | { kind: 'telegram'; token: string; url: string; status: 'pending' | 'active' | 'unsubscribed' }
  | { kind: 'email' };

interface SubscribeResponse {
  ok: boolean;
  error?: string;
  channel?: SubscribeChannel;
  status?: string;
  token?: string;
  telegramUrl?: string;
}

const POLL_MS = 3_000;
const POLL_LIMIT_MS = 15 * 60_000;
/** Themes shown before "more": the six the briefing leads with. */
const THEMES_FIRST = 6;
const HOLDINGS_ONLY_ERROR = '"Just my holdings" needs at least one holding - add a ticker or pick a topic.';

/** The three promises on the opening. Their sentences sit behind How it works. */
const PROMISES: { name: string; icon: LucideIcon; group: TileGroup; why: string[] }[] = [
  { name: 'Source-checked', icon: ShieldCheck, group: 'research', why: ['Every figure must appear on the page it was taken from, or the item is dropped before anyone sees it.'] },
  { name: 'Your holdings first', icon: Briefcase, group: 'desk', why: ['Items that touch what you hold lead, then the topics you chose, then the rest.'] },
  { name: 'Easy to leave', icon: DoorOpen, group: 'learn', why: ['Reply STOP in Telegram, or tap the unsubscribe link in any email.', 'Nothing to delete.'] },
];

const SCREEN_HEADING = 'text-figure font-bold leading-[1.1] tracking-[-0.02em] text-ink outline-none';
const CHIP = 'inline-flex min-h-11 items-center rounded-full border px-4 text-sm';
const CHIP_ON = `${CHIP} border-transparent bg-blue-tint font-semibold text-blue-info`;
const CHIP_OFF = `${CHIP} border-line-strong bg-panel text-ink-2`;
/** The kit's primary block Action, drawn here because a button that waits needs aria-disabled and its reason. */
const PRIMARY_BLOCK =
  'flex min-h-[52px] w-full items-center justify-center gap-[6px] rounded-control bg-[image:var(--lyra-brand-gradient)] px-[16px] py-[6px] text-center text-body font-semibold leading-tight text-[color:var(--lyra-on-brand)] transition hover:brightness-105 disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60';
const GROUP_LABEL = 'text-xs font-semibold uppercase tracking-[0.08em] text-ink-3';

/**
 * The opening and three short questions, one POST at the end. No account, no password: the API answers
 * with either a Telegram deep link (the bot learns the chat itself when they tap Start) or "check your
 * inbox". The same three questions in the same order as the one long form it replaced, and the same body.
 */
export function SubscribeForm({ telegram, email, live = false }: SubscribeFormProps) {
  const [screen, setScreen] = useState<Screen>('opening');
  const launchEmail = !live && email && screen === 'launch';
  const [channel, setChannel] = useState<SubscribeChannel>(telegram ? 'telegram' : 'email');
  const delivery = launchEmail ? 'email' : channel;
  const [holdingsText, setHoldingsText] = useState('');
  const [topics, setTopics] = useState<SubscribeTopic[]>([]);
  const [moreThemes, setMoreThemes] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: 'form' });
  const pollStartedAt = useRef<number>(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const holdings = normaliseHoldings(holdingsText);
  const available = telegram || email;

  // A new screen takes focus at its question, so a screen reader hears where it is; not on first load.
  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [screen, stage.kind]);

  function go(next: Screen) {
    moved.current = true;
    setError(null);
    setScreen(next);
  }

  function toggleTopic(id: SubscribeTopic) {
    setError(null);
    setTopics((current) => {
      if (current.includes(id)) return current.filter((topic) => topic !== id);
      // "Just my holdings" is a mode of its own: it stands alone, and picking a topic leaves it.
      if (id === 'holdings') return ['holdings'];
      return [...current.filter((topic) => topic !== 'holdings'), id];
    });
  }

  function topicsDone() {
    if (topics.includes('holdings') && holdings.length === 0) {
      setError(HOLDINGS_ONLY_ERROR);
      return;
    }
    go('channel');
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!available) return;
    setError(null);
    if (!launchEmail && topics.includes('holdings') && holdings.length === 0) {
      setError(HOLDINGS_ONLY_ERROR);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ channel: delivery, email: address.trim(), topics: launchEmail ? [] : topics, holdings: launchEmail ? [] : holdings, source: 'subscribe-page' }),
      });
      const data = (await response.json()) as SubscribeResponse;
      if (!response.ok || !data.ok) {
        setError(data.error || 'Could not subscribe just now - try again shortly.');
        return;
      }
      moved.current = true;
      if (data.channel === 'telegram' && data.token && data.telegramUrl) {
        pollStartedAt.current = Date.now();
        setStage({ kind: 'telegram', token: data.token, url: data.telegramUrl, status: 'pending' });
      } else {
        setStage({ kind: 'email' });
      }
    } catch {
      setError('Could not reach Lyra - check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  // After the Telegram button: ask every few seconds whether the bot has heard /start from them.
  useEffect(() => {
    if (stage.kind !== 'telegram' || stage.status !== 'pending') return;
    const token = stage.token;
    const timer = setInterval(async () => {
      if (Date.now() - pollStartedAt.current > POLL_LIMIT_MS) {
        clearInterval(timer);
        return;
      }
      try {
        const response = await fetch(`/api/subscribe?token=${encodeURIComponent(token)}`, { cache: 'no-store' });
        const data = (await response.json()) as { ok: boolean; status?: Stage extends { status: infer S } ? S : never };
        if (data.ok && data.status === 'active') {
          setStage((current) => (current.kind === 'telegram' ? { ...current, status: 'active' } : current));
        }
      } catch {
        // A missed poll is not an error - the next one asks again.
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [stage]);

  const seeTheApp = (
    <Action quiet block href="/welcome">
      See the app
    </Action>
  );
  const endHeading = (
    <h1 ref={heading} tabIndex={-1} className="sr-only">
      The evening AI briefing
    </h1>
  );

  if (stage.kind === 'telegram' && stage.status === 'active') {
    return (
      <div className="flex flex-1 flex-col gap-4">
        {endHeading}
        <Notice kind="good" headline="You are in." lines={[live ? `The first briefing arrives in Telegram ${BRIEFING_WHEN}.` : BRIEFING_NOT_YET, 'Reply STOP to the bot any time to end it.']} />
        <div className="mt-auto">{seeTheApp}</div>
      </div>
    );
  }

  if (stage.kind === 'telegram') {
    return (
      <div className="flex flex-1 flex-col gap-4">
        {endHeading}
        <Notice headline="One tap left." lines={['Open Telegram and press Start.', "Pressing Start tells Lyra's bot which chat is yours.", 'You never have to find or type a chat ID.']} />
        <p className="flex items-center gap-2 text-xs text-ink-3" aria-live="polite">
          <span aria-hidden className="inline-block h-2 w-2 animate-pulse rounded-full bg-blue" /> Waiting for Start... this page updates by itself.
        </p>
        <div className="mt-auto flex flex-col gap-2">
          <Action block external href={stage.url}>
            <Send aria-hidden size={18} /> Open Telegram
          </Action>
          {seeTheApp}
        </div>
      </div>
    );
  }

  if (stage.kind === 'email') {
    return (
      <div className="flex flex-1 flex-col gap-4">
        {endHeading}
        <Notice
          kind="good"
          headline="Check your email."
          lines={[`We sent a confirmation link to ${address.trim()}.`, 'Tap the link to confirm.', 'Nothing is sent until you open it.', 'Every briefing after that carries an unsubscribe link.']}
        />
        <div className="mt-auto">{seeTheApp}</div>
      </div>
    );
  }

  const errorNote = error ? <Notice kind="trouble" headline={error} /> : null;
  /** What the reader agrees to, under the button that sends the form. */
  const note = (
    <p id="subscribe-note" className="text-xs leading-relaxed text-ink-3">
      <Sentences
        plain
        headline={live ? `Sent ${BRIEFING_WHEN}.` : BRIEFING_NOT_YET}
        lines={[
          'Every item is checked against the source it links to.',
          'Research, not advice - Lyra never recommends.',
          <>
            {delivery === 'telegram' ? 'Reply STOP to leave.' : 'Every email has an unsubscribe link.'}{' '}
            {/* 44px to tap, without pushing the line apart. */}
            <Link href="/privacy" className="-my-[calc((44px-1lh)/2)] inline-block py-[calc((44px-1lh)/2)] text-blue-info underline">
              Privacy
            </Link>
          </>,
        ]}
      />
    </p>
  );
  const offWhy = !available ? (
    <p id="subscribe-off-why" className="text-xs text-negative-soft">
      Subscriptions are not switched on in this environment yet.
    </p>
  ) : null;
  const submitButton = (words: string) => (
    <button
      type="submit"
      className={PRIMARY_BLOCK}
      disabled={busy}
      aria-disabled={!available}
      aria-describedby={!available ? 'subscribe-off-why' : undefined}
    >
      {busy ? 'One moment...' : words} <ArrowRight aria-hidden size={16} />
    </button>
  );

  if (screen === 'opening') {
    return (
      <div className="flex flex-1 flex-col gap-4">
        <div>
          <h1 ref={heading} tabIndex={-1} className={SCREEN_HEADING}>
            The evening AI briefing
          </h1>
          <p className="mt-3 text-body text-ink-2">What moved in AI for investors.</p>
          <p className="text-body text-ink-2">Checked against the source.</p>
        </div>
        <ul className="terminal-panel overflow-hidden rounded-card">
          {PROMISES.map((promise) => (
            <li key={promise.name} className="flex min-h-[52px] items-center gap-[12px] border-b border-line px-4 last:border-b-0">
              <IconTile icon={promise.icon} group={promise.group} row />
              <span className="text-body font-semibold text-ink">{promise.name}</span>
            </li>
          ))}
        </ul>
        {!live && available && (
          <Notice
            kind="caution"
            headline="The briefing has not started yet."
            lines={[email ? 'Leave your email and Lyra will tell you when it does.' : 'Subscribing means you will get it when it starts.']}
          />
        )}
        <div className="mt-auto flex flex-col gap-2">
          {!available ? (
            <>
              <button type="button" aria-disabled="true" aria-describedby="subscribe-off-why" className={PRIMARY_BLOCK}>
                Get the briefing
              </button>
              {offWhy}
            </>
          ) : !live && email ? (
            <>
              <Action block onClick={() => go('launch')}>
                Tell me when it starts
              </Action>
              <Action quiet block onClick={() => go('holdings')}>
                Choose topics and delivery
              </Action>
            </>
          ) : (
            <Action block onClick={() => go('holdings')}>
              Get the briefing
            </Action>
          )}
        </div>
        <div className="text-xs text-ink-3">
          {live && <p>Weekday evenings.</p>}
          <p>No account needed.</p>
          <button type="button" aria-expanded={howOpen} aria-controls="subscribe-how" onClick={() => setHowOpen(!howOpen)} className="min-h-11 text-sm font-semibold text-blue-info">
            How it works
          </button>
          <div id="subscribe-how" hidden={!howOpen} className="space-y-2 text-sm text-ink-2">
            {PROMISES.map((promise) => (
              <p key={promise.name}>
                <Sentences headline={promise.name} headlineClassName="text-ink" lines={promise.why} />
              </p>
            ))}
            <p>
              <Sentences headline="Topics" headlineClassName="text-ink" lines={['None picked means every theme and every desk.', 'Your themes lead; a chosen desk is the only desk you get.']} />
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (screen === 'launch') {
    return (
      <form onSubmit={submit} className="flex flex-1 flex-col gap-4" aria-describedby="subscribe-note">
        <button type="button" onClick={() => go('opening')} aria-label="Back" className="-ml-[12px] grid h-11 w-11 shrink-0 place-items-center text-ink-2">
          <ChevronLeft aria-hidden size={20} />
        </button>
        <h1 ref={heading} tabIndex={-1} className={SCREEN_HEADING}>
          Email me when the briefing starts
        </h1>
        <TextField label="Email" type="email" inputMode="email" value={address} onChange={setAddress} placeholder="you@example.com" input={{ autoComplete: 'email', required: true }} />
        <p className="text-xs text-ink-3">
          <Sentences plain headline="All themes and desks are included." lines={['Confirm your address by email.']} />
        </p>
        {errorNote}
        <div className="mt-auto flex flex-col gap-2">
          {submitButton('Confirm by email')}
          {offWhy}
          {note}
        </div>
      </form>
    );
  }

  if (screen === 'holdings') {
    return (
      <div className="flex flex-1 flex-col gap-4">
        <StepHeader step={1} of={3} label="Sign-up" onBack={() => go('opening')} />
        <div>
          <h1 ref={heading} tabIndex={-1} className={SCREEN_HEADING}>
            What do you hold?
          </h1>
          <p className="mt-3 text-sub text-ink-2">
            <Sentences plain headline="Optional." lines={['News on these comes first.']} />
          </p>
        </div>
        <TextField
          label="Tickers"
          value={holdingsText}
          onChange={setHoldingsText}
          placeholder="NVDA, QQQ, CRWD"
          hint={holdings.length ? `Flagged first: ${holdings.join(', ')}` : `Separate them with commas - up to ${MAX_HOLDINGS}.`}
          input={{ autoComplete: 'off', autoCapitalize: 'characters' }}
        />
        <div className="mt-auto flex flex-col gap-2">
          <Action block onClick={() => go('topics')}>
            Continue
          </Action>
          <Action
            quiet
            block
            onClick={() => {
              setHoldingsText('');
              go('topics');
            }}
          >
            Skip
          </Action>
        </div>
      </div>
    );
  }

  if (screen === 'topics') {
    const themes = SUBSCRIBE_TOPICS.filter((topic) => topic.group === 'theme');
    // A chosen theme is never hidden behind "more".
    const showAll = moreThemes || themes.slice(THEMES_FIRST).some((topic) => topics.includes(topic.id));
    const chip = (topic: (typeof SUBSCRIBE_TOPICS)[number]) => {
      const on = topics.includes(topic.id);
      return (
        <button key={topic.id} type="button" aria-pressed={on} onClick={() => toggleTopic(topic.id)} className={on ? CHIP_ON : CHIP_OFF} title={topic.blurb}>
          {topic.label}
        </button>
      );
    };
    return (
      <div className="flex flex-1 flex-col gap-4">
        <StepHeader step={2} of={3} label="Sign-up" onBack={() => go('holdings')} />
        <div>
          <h1 ref={heading} tabIndex={-1} className={SCREEN_HEADING}>
            What do you want to hear about?
          </h1>
          <p className="mt-3 text-sub text-ink-2">None picked means everything.</p>
        </div>
        {/* The briefing's own spine: its themes (each a page in the app) and its four standing desks. */}
        <div className="space-y-3" role="group" aria-label="Topics">
          <p className={GROUP_LABEL}>Themes</p>
          <div className="flex flex-wrap gap-2">
            {(showAll ? themes : themes.slice(0, THEMES_FIRST)).map(chip)}
            {!showAll && (
              <button type="button" onClick={() => setMoreThemes(true)} className={CHIP_OFF}>
                {themes.length - THEMES_FIRST} more
              </button>
            )}
          </div>
          <p className={GROUP_LABEL}>Desks</p>
          <div className="flex flex-wrap gap-2">{SUBSCRIBE_TOPICS.filter((topic) => topic.group === 'desk').map(chip)}</div>
          <div className="flex flex-wrap gap-2">{SUBSCRIBE_TOPICS.filter((topic) => topic.group === 'holdings').map(chip)}</div>
        </div>
        {topics.length > 0 && (
          <ul className="space-y-1 text-xs text-ink-3">
            {SUBSCRIBE_TOPICS.filter((topic) => topics.includes(topic.id)).map((topic) => (
              <li key={topic.id}>{topic.blurb}</li>
            ))}
          </ul>
        )}
        {errorNote}
        <div className="mt-auto">
          <Action block onClick={topicsDone}>
            Continue
          </Action>
        </div>
      </div>
    );
  }

  const channels = [
    ...(telegram ? [{ value: 'telegram' as const, label: 'Telegram', second: "One tap to open Lyra's bot", icon: Send }] : []),
    ...(email ? [{ value: 'email' as const, label: 'Email', second: 'Confirm by a link we send', icon: Mail }] : []),
  ];
  return (
    <form onSubmit={submit} className="flex flex-1 flex-col gap-4" aria-describedby="subscribe-note">
      <StepHeader step={3} of={3} label="Sign-up" onBack={() => go('topics')} />
      <h1 ref={heading} tabIndex={-1} id="subscribe-where" className={SCREEN_HEADING}>
        Where should it go?
      </h1>
      {channels.length > 0 && (
        <div className="terminal-panel overflow-hidden rounded-card">
          <ChoiceList label="Where should it go?" labelledBy="subscribe-where" mark="pick" choices={channels} value={channel} onChange={setChannel} />
        </div>
      )}
      {delivery === 'email' && email && (
        <TextField label="Email" type="email" inputMode="email" value={address} onChange={setAddress} placeholder="you@example.com" input={{ autoComplete: 'email', required: true }} />
      )}
      {errorNote}
      <div className="mt-auto flex flex-col gap-2">
        {submitButton(delivery === 'telegram' ? 'Continue to Telegram' : 'Send me the briefing')}
        {offWhy}
        {note}
      </div>
    </form>
  );
}
