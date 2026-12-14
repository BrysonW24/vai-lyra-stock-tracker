'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { emailProblem } from '@/components/forms/checks';
import { BrandLogo } from '@/components/BrandLogo';
import { Sentences } from '@/components/Sentences';
import { Action, Notice } from '@/components/ScreenKit';
import { OpeningRow, PageHeader, TextField } from '@/components/ScreenKitForms';

/** The service's own words for the common failures, as a sentence that says what to do. */
export function plainAuthError(message: string, mode: 'login' | 'signup'): string {
  const text = message.toLowerCase();
  if (text.includes('already registered') || text.includes('already been registered')) return 'That email already has an account. Sign in instead.';
  if (text.includes('invalid login') || text.includes('invalid credentials')) return 'That email and PIN do not match.';
  if (text.includes('email not confirmed')) return 'Confirm your email first: open the link we sent you, then sign in.';
  if (text.includes('rate limit') || text.includes('too many')) return 'Too many tries. Wait a minute and try again.';
  if (text.includes('password should be')) return 'Your PIN must be 6 digits.';
  return mode === 'signup' ? `We could not create the account: ${message}` : message;
}

/**
 * Simple, founder-friendly auth: first name, last name, email and a 6-digit PIN.
 * The PIN is the account secret (mapped to the Supabase password, which needs ≥6 chars).
 * In demo mode (no Supabase configured) the form is shown as a preview and the button
 * drops straight into the demo console.
 */
export function AuthForm({ mode, linkProblem }: { mode: 'login' | 'signup'; /** A confirmation link that failed: a headline, then further lines. */ linkProblem?: string[] }) {
  const router = useRouter();
  const supabase = createSupabaseBrowserClient();
  const demo = !supabase;

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  // What the account service said, kept under the box it belongs to.
  const [error, setError] = useState<{ box: 'email' | 'pin'; text: string } | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [showLinkProblem, setShowLinkProblem] = useState(Boolean(linkProblem));
  const [loading, setLoading] = useState(false);
  const [showPin, setShowPin] = useState(false);
  // Nothing is marked wrong before the first try; after it each sentence clears as its box is fixed.
  const [problems, setProblems] = useState<Partial<Record<'firstName' | 'lastName' | 'email' | 'pin', string>>>({});
  const form = useRef<HTMLFormElement>(null);
  const pinNote = useRef('');

  function check(): typeof problems {
    const found: typeof problems = {};
    if (mode === 'signup' && !firstName.trim()) found.firstName = 'Type your first name.';
    if (mode === 'signup' && !lastName.trim()) found.lastName = 'Type your last name.';
    if (!email.trim()) found.email = 'Type your email, like name@example.com.';
    else if (emailProblem(email)) found.email = 'That does not look like an email address. Type it like name@example.com.';
    if (pin.length < 6) found.pin = pinNote.current || 'Your PIN is 6 digits, numbers only.';
    return found;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setShowLinkProblem(false);

    const found = check();
    setProblems(found);
    const first = (['firstName', 'lastName', 'email', 'pin'] as const).find((name) => found[name]);
    if (first) {
      form.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
      return;
    }

    // Demo mode: no backend yet - route into onboarding (which the demo middleware allows and which
    // sets the onboarded cookie). Pushing to '/' here would bounce back to /welcome (no cookie yet).
    if (!supabase) {
      router.push('/onboarding');
      return;
    }

    setLoading(true);
    if (mode === 'signup') {
      const { error: signUpError } = await supabase.auth.signUp({
        email,
        password: pin,
        options: {
          data: {
            first_name: firstName,
            last_name: lastName,
            display_name: `${firstName} ${lastName}`.trim() || email.split('@')[0],
          },
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (signUpError) {
        const text = plainAuthError(signUpError.message, 'signup');
        setError({ box: text.startsWith('That email') ? 'email' : 'pin', text });
      } else setSentTo(email);
    } else {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password: pin });
      if (signInError) setError({ box: 'pin', text: plainAuthError(signInError.message, 'login') });
      else {
        router.push('/');
        router.refresh();
      }
    }
    setLoading(false);
  }

  function changePin(typed: string) {
    const digits = typed.replace(/\D/g, '').slice(0, 6);
    pinNote.current = digits !== typed && /\D/.test(typed) ? 'Numbers only - 6 digits.' : '';
    setPin(digits);
    if (pinNote.current) setProblems((prev) => ({ ...prev, pin: pinNote.current }));
    else setProblems((prev) => ({ ...prev, pin: digits.length === 6 ? undefined : prev.pin }));
  }

  const signup = mode === 'signup';

  return (
    <div className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 py-3 sm:flex-none sm:rounded-panel sm:border sm:border-line sm:bg-panel sm:p-6">
      <PageHeader title={signup ? 'Create your account' : 'Sign in'} backHref="/welcome" mark={<BrandLogo size={32} />} />

      {demo && (
        <Notice headline="Solo mode: there are no accounts here." lines={['Your watchlist, holdings and trade log stay in this browser.']} />
      )}
      {showLinkProblem && linkProblem && <Notice kind="caution" headline={linkProblem[0]} lines={linkProblem.slice(1)} />}

      {sentTo ? (
        <>
          <Notice kind="good" headline="Check your email." lines={[`Tap the link we sent to ${sentTo}.`, 'Then sign in with your PIN.', 'Not there in a minute? Look in junk.']} />
          <div className="mt-auto grid gap-2">
            <Action wide href="/auth/login">
              Sign in
            </Action>
            <Action quiet wide onClick={() => setSentTo(null)}>Use a different email</Action>
          </div>
        </>
      ) : (
        <form ref={form} onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col gap-3">
          {signup && (
            <div className="grid grid-cols-2 items-start gap-2">
              <TextField label="First name" value={firstName} onChange={setFirstName} error={problems.firstName} input={{ name: 'firstName', autoComplete: 'given-name' }} />
              <TextField label="Last name" value={lastName} onChange={setLastName} error={problems.lastName} input={{ name: 'lastName', autoComplete: 'family-name' }} />
            </div>
          )}
          <TextField
            label="Email"
            type="email"
            placeholder="name@example.com"
            value={email}
            onChange={setEmail}
            error={problems.email ?? (error?.box === 'email' ? error.text : undefined)}
            input={{ name: 'email', autoComplete: 'email' }}
          />
          <TextField
            label={signup ? <>PIN<span className="sr-only"> (6 digits, numbers only)</span></> : <>PIN<span className="sr-only"> (6 digits)</span></>}
            type={showPin ? 'text' : 'password'}
            inputMode="numeric"
            placeholder="6 digits"
            value={pin}
            onChange={changePin}
            error={problems.pin ?? (error?.box === 'pin' ? error.text : undefined)}
            input={{ name: 'pin', autoComplete: signup ? 'new-password' : 'current-password', pattern: '[0-9]*' }}
            suffix={
              <button type="button" onClick={() => setShowPin((value) => !value)} aria-pressed={showPin} className="min-h-11 px-3 text-sm font-semibold text-ink-2">
                {showPin ? 'Hide' : 'Show'}
              </button>
            }
          />
          {!signup && (
            <ul>
              <OpeningRow name="Forgot your PIN?">
                <Sentences headline="Lyra cannot reset a PIN by email yet." plain lines={['Create a new account with another email to carry on, or ask the person who runs this Lyra.']} />
              </OpeningRow>
            </ul>
          )}

          <div className="mt-auto grid gap-2 pt-2">
            <Action type="submit" wide disabled={loading}>
              {loading ? 'Working…' : demo ? 'Continue without an account' : signup ? 'Create account' : 'Sign in'}
            </Action>
            <Action quiet wide href={signup ? '/auth/login' : '/auth/signup'}>
              {signup ? 'I have an account' : 'Create an account'}
            </Action>
          </div>
        </form>
      )}

      {!demo && (
        <p className="text-xs leading-relaxed text-ink-3">
          {signup ? 'Your names and holdings stay private to you' : 'Your names and holdings are kept with your account'} ·{' '}
          <Link href="/privacy" className="inline-block py-[calc((44px-1lh)/2)] -my-[calc((44px-1lh)/2)] underline underline-offset-2 hover:text-ink">
            Privacy
          </Link>
        </p>
      )}
    </div>
  );
}
