'use client';

import { ChannelLogo } from '@/components/notifications/ChannelLogo';
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronDown, ExternalLink, ShieldCheck } from 'lucide-react';
import { TelegramCommands } from './TelegramCommands';
import { BrandLogo } from '@/components/BrandLogo';
import { PROD_ORIGIN } from '@/lib/community-contract';
import { TelegramSignInLine, TelegramStatusCard } from '@/components/notifications/TelegramStatusCard';

type Mode = 'commands' | 'basic' | 'alerts' | 'invite' | 'expired';
type Setup = { mode: Mode; ticket?: string };

function currentSetup(): Setup {
  const hash = window.location.hash;
  if (hash === '#commands') return { mode: 'commands' };
  if (hash === '#alerts') return { mode: 'alerts' };
  if (!hash.startsWith('#join')) return { mode: 'basic' };
  // Only forward time-limited member tickets. The bot checks their signature and capacity.
  const ticket = /^#join=(g1_(\d{10})_[0-9a-f]{32})$/.exec(hash);
  return ticket && Number(ticket[2]) * 1000 > Date.now()
    ? { mode: 'invite', ticket: ticket[1] }
    : { mode: 'expired' };
}

const tap = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-info motion-reduce:transition-none';
const store = `${tap} flex-1 border border-line-strong bg-panel text-ink hover:bg-well`;
const primary = `${tap} w-full bg-[image:var(--lyra-brand-gradient)] text-[color:var(--lyra-on-brand)] hover:brightness-105`;

// The guide's step button once the reader's own card is above it: the card holds the one main action (Connect
// Telegram), or none when connected, so the step's button is quiet.
const plain = `${tap} w-full border border-line-strong bg-panel text-ink hover:bg-well`;

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      <span aria-hidden className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-panel text-sm font-bold text-blue-info">{number}</span>
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-semibold leading-7">{title}</h2>
        <div className="text-sm leading-5 text-ink-2">{children}</div>
      </div>
    </li>
  );
}

/**
 * /telegram: one guide for everyone, with the reader's own connection on top. Signed in, the page sits in
 * the app frame and shows the Telegram card from Notifications; signed out, a line to sign in; on Solo,
 * why setup continues on Lyra. From 1024px the example of what reaches you sits beside the guide.
 */
export function TelegramSetup({ bot, solo, signedIn = false, framed = false, preview }: {
  bot: string | null;
  solo: boolean;
  signedIn?: boolean;
  /** Inside the app frame, which draws its own header and main landmark. */
  framed?: boolean;
  preview?: ReactNode;
}) {
  const [setup, setSetup] = useState<Setup | null>(null);
  useEffect(() => {
    const sync = () => setSetup(currentSetup());
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const commands = setup?.mode === 'commands';
  const invite = setup?.mode === 'invite';
  const alerts = setup?.mode === 'alerts';
  const expired = setup?.mode === 'expired';
  const url = bot ? `https://t.me/${bot}${invite ? `?start=c${setup?.ticket}` : ''}` : null;
  const destination = solo ? `${PROD_ORIGIN}/account/notifications` : '/account/notifications';
  const stepButton = signedIn && !solo && !invite ? plain : primary;
  const beside = Boolean(preview && setup && !invite && !expired);
  const Root = framed ? 'div' : 'main';
  return (
    <Root className={framed ? 'pb-28 pt-1 xl:pb-6' : 'min-h-screen bg-ground px-4 pb-12 pt-5 text-ink sm:pt-12'}>
      <div className={`mx-auto max-w-[30rem] ${beside ? 'lg:grid lg:max-w-[58rem] lg:grid-cols-[minmax(0,30rem)_minmax(0,1fr)] lg:gap-x-10' : ''}`}>
      <div className="min-w-0">
      {!framed && <div className="mb-5 flex items-center gap-3">
        <Link href="/welcome" aria-label="Lyra home" className="inline-flex min-h-11 min-w-11 items-center"><BrandLogo size={44} /></Link>
        <span aria-hidden className="w-6 border-t-2 border-dotted border-line-strong" />
        <ChannelLogo channel="telegram" size={44} />
      </div>}
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Lyra on Telegram</h1>
      {!setup ? <p role="status" className="mt-2 text-sm text-ink-2">Opening setup…</p> : expired ? (
        <div role="alert" className="mt-4 space-y-3">
          <h2 className="font-semibold">This invite is incomplete or expired.</h2>
          <p>Ask the person who invited you to send a fresh link using /invite.</p>
          <a className={store} href="#basic">Open the public guide</a>
        </div>
      ) : (
        <>
          <p className="mt-1 text-sm leading-5 text-ink-2">
            {commands ? 'Find a command, then type it in your private chat with Lyra.' : invite ? 'Join a private circle for market reads and questions without a Lyra account.'
              : alerts ? 'Connect your own Lyra account to get personal alerts.'
                : signedIn ? 'Get your Lyra messages in a private chat.' : 'Get market updates in a private chat without a Lyra account.'}
          </p>
          {!invite && !solo && (signedIn ? <TelegramStatusCard /> : <TelegramSignInLine />)}
          {!invite && <nav aria-label="Setup type" className="mt-4 flex rounded-control border border-line bg-well p-1">
            {([['basic', 'Start'], ['alerts', 'Alerts'], ['commands', 'Commands']] as const).map(([mode, name]) => (
              <a key={mode} href={`#${mode}`} aria-current={mode === setup.mode ? 'page' : undefined}
                className={`${tap} min-w-0 flex-1 !px-1 text-center ${mode === setup.mode ? 'bg-panel text-blue-info shadow-sm' : 'text-ink-2'}`}>{name}</a>
            ))}
          </nav>}
          {commands ? <TelegramCommands bot={bot} /> : <ol className="relative mt-6 before:absolute before:bottom-6 before:left-[13px] before:top-2 before:border-l before:border-line-strong">
            <Step number={1} title="Get Telegram">
              <p>If you already use Telegram, skip to step 2.</p><p>Otherwise, install it, sign in and come back here.</p>
              <div className="mt-3 flex gap-2">
                <a href="https://telegram.org/dl/ios" target="_blank" rel="noopener noreferrer" className={store}>iPhone <ExternalLink size={14} aria-hidden /></a>
                <a href="https://telegram.org/dl/android" target="_blank" rel="noopener noreferrer" className={store}>Android <ExternalLink size={14} aria-hidden /></a>
              </div>
            </Step>
            <Step number={2} title={alerts ? 'Connect your account' : invite ? 'Open your invite' : 'Open Lyra'}>
              {alerts ? (
                <>
                  <p>Sign in to Lyra and tap <strong>Connect Telegram</strong> in Notifications.</p><p>The link lasts 10 minutes.</p>
                  <a href={destination} className={`${stepButton} mt-3`}>Open Notifications <ArrowRight size={17} aria-hidden /></a>
                </>
              ) : url ? (
                <>
                  <p>Check the name and press <strong>Start</strong>.<strong className="block break-words text-ink">@{bot}</strong>{invite && 'Joining shares your first name with the circle owners.'}</p>
                  <a className={`${stepButton} mt-3`} href={url} rel="noopener noreferrer" target="_blank">{invite ? 'Join in Telegram' : 'Open Telegram'} <ArrowRight size={17} aria-hidden /></a>
                </>
              ) : solo && !invite ? (
                <>
                  <p className="font-semibold text-ink">No notification delivery in Solo.</p>
                  <p>Solo shows changes while Lyra is open.</p>
                  <a href={`${PROD_ORIGIN}/telegram`} className={`${primary} mt-3`}>Continue on Lyra <ArrowRight size={17} aria-hidden /></a>
                </>
              ) : <div role="alert"><p>Telegram setup is temporarily unavailable.</p><p>Reopen this link later.</p></div>}
            </Step>
            <Step number={3} title={alerts ? 'Confirm in Telegram' : invite ? 'Choose your reads' : 'Check the reply'}>
              {alerts ? <p>Press <strong>Start</strong>, then <strong>Yes, connect this chat</strong> only if you started the request.</p>
                : invite ? <p>Pick morning, evening or both.<br />Choose stocks and topics later.</p>
                  : <p>Send <strong>/status</strong> and look for “Lyra is online”.<br />“Not linked” is normal without personal alerts.</p>}
            </Step>
            {(invite || alerts) && <Step number={4} title={invite ? 'Review and finish' : 'Check your connection'}>
              {invite ? <p>Tap <strong>Looks right</strong>.<br />Try <strong>/read</strong> for the latest market read or <strong>/pause</strong> to pause delivery.</p>
                : <p>Send <strong>/status</strong> and look for <strong>Account · Connected</strong>.<br />Return to Notifications to choose your alerts.</p>}
            </Step>}
          </ol>}
          <details className="mt-5 border-t border-line py-1 text-sm text-ink-2">
            <summary className="group flex min-h-11 cursor-pointer list-none items-center justify-between font-medium text-ink">Need a hand? <ChevronDown aria-hidden size={17} className="transition-transform group-open:rotate-180 motion-reduce:transition-none" /></summary>
            <p>{invite ? 'Ask the owner for a fresh /invite or a spot if the circle is full.' : alerts ? 'If the link expired, return to Notifications and tap Connect Telegram again.' : 'Type /help in the bot chat or reopen your friend’s original invitation to join their circle.'}</p>
            <a href="https://telegram.org/apps" rel="noopener noreferrer" target="_blank" className="inline-flex min-h-11 items-center font-medium text-blue-info underline">Telegram for desktop and web</a>
          </details>
          <p className="flex gap-2 text-xs leading-5 text-ink-2"><ShieldCheck size={16} aria-hidden className="mt-0.5 shrink-0" />Lyra never asks for login codes in chat.</p>
        </>
      )}
      </div>
      {beside && <aside className="hidden lg:block lg:pt-14">{preview}</aside>}
      </div>
    </Root>
  );
}
