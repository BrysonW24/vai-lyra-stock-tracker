'use client';

import { useEffect, useRef, useState } from 'react';
import { Mail, Search, Smartphone } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { useIsNativeShell } from '@/lib/native/platform';
import { emailProblem } from '@/components/forms/checks';
import { BrandLogo } from '@/components/BrandLogo';
import { Action, EmptyState, ICON, Notice } from '@/components/ScreenKit';
import { PageHeader, StepHeader, TextField } from '@/components/ScreenKitForms';
import { askedAgainTooSoon, noteLinkAsked, notePinLinkAsked, plainPinError, sendWaitMs, takeForgotEmail } from '@/lib/auth/pin-link';

/** Not in the drawing: the words for asking again too soon. */
const WAIT = 'Wait a minute, then send it again.';
/** The site's address, as a person types it. */
const SITE = 'lyra.vivacityai.com.au';
const TEXT_LINK = 'inline-flex min-h-11 items-center justify-center px-3 text-sm font-semibold text-blue-info hover:underline';

/**
 * Forgot your PIN, steps 1 and 2 of 3 (auth-forgot-pin-b-v3.html, frames 2, 3, 6, 7 and 8): type the email, then
 * check the email. The second step reads the same whether or not that email has an account.
 */
export function ForgotPinForm() {
  const supabase = createSupabaseBrowserClient();
  // The emailed link opens in Safari, not in the iPhone app, so the app sends none: it says where to do this.
  const inApp = useIsNativeShell();
  const [email, setEmail] = useState('');
  const [problem, setProblem] = useState<string>();
  const [failed, setFailed] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const box = useRef<HTMLFormElement>(null);

  // The email typed on sign in, read after the first paint: the server cannot see this tab.
  useEffect(() => {
    const kept = takeForgotEmail();
    if (kept) setEmail(kept);
  }, []);

  async function send(to: string) {
    if (!supabase) return;
    // One ask a minute from this tab, the same for every email, so the wait says nothing about any of them.
    if (sendWaitMs(Date.now()) > 0) {
      setFailed(WAIT);
      return;
    }
    setFailed(null);
    setSending(true);
    notePinLinkAsked();
    noteLinkAsked(Date.now());
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(to, { redirectTo: `${window.location.origin}/auth/callback` });
      // The service's own short wait is answered as the first ask was, so the page reads the same every time.
      if (error && !askedAgainTooSoon(error.message)) setFailed(plainPinError(error.message, 'send'));
      else setSentTo(to);
    } catch {
      setFailed(plainPinError('', 'send'));
    }
    setSending(false);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const typed = email.trim();
    const found = !typed ? 'Type your email, like name@example.com.' : emailProblem(typed) ? 'Type it like name@example.com.' : undefined;
    setProblem(found);
    if (found) {
      box.current?.querySelector<HTMLInputElement>('[name="email"]')?.focus();
      return;
    }
    void send(typed);
  }

  return (
    <div className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 py-3 sm:flex-none sm:rounded-panel sm:border sm:border-line sm:bg-panel sm:p-6">
      <PageHeader large title="Forgot your PIN" backHref="/auth/login" mark={<BrandLogo size={32} />} />

      {!supabase ? (
        <>
          <Notice headline="Solo mode: there are no accounts here." lines={['There is no account PIN to change.']} />
          <div className="mt-auto grid gap-2 pt-2">
            <Action block href="/auth/login">Back to sign in</Action>
          </div>
        </>
      ) : inApp ? (
        <>
          <Notice headline="Do this in Safari" lines={[`Open ${SITE} in Safari and press Forgot your PIN?`, 'Your new PIN then works here too.']} />
          <div className="mt-auto grid gap-2 pt-2">
            <Action block href="/auth/login">Back to sign in</Action>
          </div>
        </>
      ) : sentTo ? (
        <>
          <StepHeader step={2} of={3} label="Forgot your PIN" />
          <div role="status">
            <EmptyState icon={Mail} line="Check your email" second={`Sent to ${sentTo}`} group="discover" />
          </div>
          {/* The drawing's "Good for 1 hour" is left out: how long the link lasts is the account service's setting. */}
          <ul className="grid gap-1 text-base font-semibold text-ink">
            <li className="flex min-h-11 items-center gap-3">
              <Smartphone aria-hidden size={ICON.body} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
              Open it in this browser
            </li>
            <li className="flex min-h-11 items-center gap-3">
              <Search aria-hidden size={ICON.body} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
              If it is not there, look in junk
            </li>
          </ul>
          {failed && <Notice kind="caution" headline={failed} />}
          <div className="mt-auto grid gap-2 pt-2">
            <Action quiet block disabled={sending} onClick={() => void send(sentTo)}>
              {sending ? 'Sending the link' : 'Send it again'}
            </Action>
            <button type="button" className={TEXT_LINK} onClick={() => { setSentTo(null); setFailed(null); }}>
              Use a different email
            </button>
          </div>
        </>
      ) : (
        <form ref={box} onSubmit={submit} noValidate className="flex flex-1 flex-col gap-3">
          <StepHeader step={1} of={3} label="Forgot your PIN" />
          <div role="status">
            <EmptyState icon={Mail} line={sending ? 'Sending the link' : 'We email you a link'} />
          </div>
          {failed && <Notice kind="caution" headline={failed} />}
          <TextField
            label="Email"
            type="email"
            placeholder="name@example.com"
            value={email}
            onChange={(typed) => { setEmail(typed); if (problem) setProblem(undefined); }}
            error={problem}
            input={{ name: 'email', autoComplete: 'email' }}
          />
          <div className="mt-auto grid gap-2 pt-2">
            <Action type="submit" block disabled={sending}>
              {sending ? 'Sending the link' : failed && failed !== WAIT ? 'Try again' : 'Email me a link'}
            </Action>
            <Action quiet block href="/auth/login">Back to sign in</Action>
          </div>
        </form>
      )}
    </div>
  );
}
