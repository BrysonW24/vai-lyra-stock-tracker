'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { emailProblem } from '@/components/forms/checks';
import { BrandLogo } from '@/components/BrandLogo';

// Inputs sit on a recessed well (PATTERNS.md); focus rings are blue-focus per the token roles.
const inputClass =
  'w-full rounded-cell border border-line-strong bg-well px-3 py-2.5 text-sm text-ink placeholder:text-ink-dim outline-none transition focus:border-blue-focus/60 focus:ring-1 focus:ring-blue-focus/30';

const LABEL = 'mb-1 block text-xs font-medium text-ink-2';
const FIELD_ERROR = 'mt-1 text-xs leading-snug text-negative-soft';

/** The service's own words for the common failures, as a sentence that says what to do. */
export function plainAuthError(message: string, mode: 'login' | 'signup'): string {
  const text = message.toLowerCase();
  if (text.includes('already registered') || text.includes('already been registered')) return 'That email already has an account. Sign in instead.';
  if (text.includes('invalid login') || text.includes('invalid credentials')) return 'That email and PIN do not match. Check both, or create an account if you are new.';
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
export function AuthForm({ mode, initialError = null }: { mode: 'login' | 'signup'; initialError?: string | null }) {
  const router = useRouter();
  const supabase = createSupabaseBrowserClient();
  const demo = !supabase;

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(initialError);
  const [notice, setNotice] = useState<string | null>(null);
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
    setNotice(null);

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
      if (signUpError) setError(plainAuthError(signUpError.message, 'signup'));
      else setNotice(`Account created. We've sent a confirmation link to ${email}. Tap it to verify, then come back and sign in with your PIN.`);
    } else {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password: pin });
      if (signInError) setError(plainAuthError(signInError.message, 'login'));
      else {
        router.push('/');
        router.refresh();
      }
    }
    setLoading(false);
  }

  return (
    <div className="terminal-panel rounded-panel w-full max-w-sm border-line-strong p-6">
      <Link href="/welcome" className="mb-2 -ml-2 inline-flex min-h-[44px] items-center gap-1 px-2 text-xs text-ink-3 transition hover:text-ink">
        ← Back
      </Link>
      <div className="mb-5 flex flex-col items-center gap-2 text-center">
        <BrandLogo size={34} showWordmark />
        {/* The screen's one main heading; it looks as it did when it was a paragraph. */}
        <h1 className="text-xs font-normal text-ink-3">
          {mode === 'signup' ? 'Create your Lyra account' : 'Sign in to Lyra'}
        </h1>
      </div>

      {demo && (
        <p className="mb-3 rounded-cell border border-accent-border/40 bg-accent-tint/60 px-3 py-2 text-[11px] leading-snug text-accent">
          Solo mode - this Lyra runs without accounts, so there is nothing to sign
          {mode === 'signup' ? ' up for' : ' into'}. Your watchlist, holdings, and trade log stay
          in this browser. Continue straight in; self-hosters can add the Supabase env vars (see
          .env.example) to turn real accounts on.
        </p>
      )}

      <form ref={form} onSubmit={handleSubmit} noValidate className="space-y-3">
        {mode === 'signup' && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="auth-first-name" className={LABEL}>First name</label>
              <input
                id="auth-first-name"
                name="firstName"
                className={inputClass}
                type="text"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                autoComplete="given-name"
                aria-invalid={Boolean(problems.firstName)}
                aria-describedby={problems.firstName ? 'auth-first-name-error' : undefined}
              />
              {problems.firstName && <p id="auth-first-name-error" role="alert" className={FIELD_ERROR}>{problems.firstName}</p>}
            </div>
            <div>
              <label htmlFor="auth-last-name" className={LABEL}>Last name</label>
              <input
                id="auth-last-name"
                name="lastName"
                className={inputClass}
                type="text"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                autoComplete="family-name"
                aria-invalid={Boolean(problems.lastName)}
                aria-describedby={problems.lastName ? 'auth-last-name-error' : undefined}
              />
              {problems.lastName && <p id="auth-last-name-error" role="alert" className={FIELD_ERROR}>{problems.lastName}</p>}
            </div>
          </div>
        )}
        <div>
          <label htmlFor="auth-email" className={LABEL}>Email</label>
          <input
            id="auth-email"
            name="email"
            className={inputClass}
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            aria-invalid={Boolean(problems.email)}
            aria-describedby={problems.email ? 'auth-email-error' : undefined}
          />
          {problems.email && <p id="auth-email-error" role="alert" className={FIELD_ERROR}>{problems.email}</p>}
        </div>
        <div>
          <label htmlFor="auth-pin" className={LABEL}>
            {mode === 'signup' ? 'PIN (6 digits, numbers only)' : 'PIN (6 digits)'}
          </label>
          <div className="relative">
            <input
              id="auth-pin"
              name="pin"
              className={`${inputClass} pr-16 text-center text-lg tracking-[0.5em]`}
              type={showPin ? 'text' : 'password'}
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="••••••"
              value={pin}
              onChange={(event) => {
                const typed = event.target.value;
                const digits = typed.replace(/\D/g, '').slice(0, 6);
                pinNote.current = digits !== typed && /\D/.test(typed) ? 'Numbers only - 6 digits.' : '';
                setPin(digits);
                if (pinNote.current) setProblems((prev) => ({ ...prev, pin: pinNote.current }));
                else setProblems((prev) => ({ ...prev, pin: digits.length === 6 ? undefined : prev.pin }));
              }}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              aria-invalid={Boolean(problems.pin)}
              aria-describedby={problems.pin ? 'auth-pin-error' : undefined}
            />
            <button
              type="button"
              onClick={() => setShowPin((value) => !value)}
              aria-pressed={showPin}
              className="absolute right-1 top-1/2 min-h-[44px] -translate-y-1/2 px-3 text-xs font-medium text-ink-2 hover:text-ink"
            >
              {showPin ? 'Hide' : 'Show'}
            </button>
          </div>
          {problems.pin && <p id="auth-pin-error" role="alert" className={FIELD_ERROR}>{problems.pin}</p>}
          {mode === 'login' && (
            <p className="mt-1 text-xs leading-snug text-ink-3">
              Forgot your PIN? Lyra cannot reset a PIN by email yet. Create a new account with another email to carry on, or ask the person who runs this Lyra.
            </p>
          )}
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-[#7f1d1d] bg-[#2b1214] px-3 py-2.5">
            <CircleAlert size={16} className="mt-px shrink-0 text-[#ff6b6b]" />
            <p className="text-[13px] leading-relaxed text-[#ffb4b4]">{error}</p>
          </div>
        )}
        {notice && (
          <div className="flex items-start gap-2.5 rounded-lg border border-[#1d7f55] bg-[#0d251b] px-3 py-3">
            <CheckCircle2 size={18} className="mt-px shrink-0 text-[#43d18b]" />
            <div>
              <p className="text-[13px] font-semibold text-[#43d18b]">Account created</p>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#a7e9c8]">{notice.replace(/^Account created\.\s*/, '')}</p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#7faa92]">Don&apos;t see it within a minute? Check your <span className="font-semibold">spam / junk</span> folder and mark it &ldquo;not junk&rdquo; - new senders sometimes land there.</p>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-md bg-gradient-to-r from-[#5674e3] via-[#43d18b] to-[#f3a33a] px-4 py-2.5 text-sm font-semibold uppercase tracking-[0.12em] text-[#07090c] shadow-[0_10px_24px_-10px_rgba(67,209,139,0.65)] transition hover:brightness-110 disabled:opacity-50"
        >
          {loading ? 'Working…' : demo ? 'Continue without an account' : mode === 'signup' ? 'Create account' : 'Sign in'}
        </button>
      </form>

      <p className="mt-4 text-center text-xs text-[#8190a0]">
        {mode === 'signup' ? (
          <>Already have an account? <Link href="/auth/login" className="max-sm:inline-flex max-sm:min-h-[44px] max-sm:items-center text-[#f3a33a] hover:underline">Sign in</Link></>
        ) : (
          <>New here? <Link href="/auth/signup" className="max-sm:inline-flex max-sm:min-h-[44px] max-sm:items-center text-[#f3a33a] hover:underline">Create an account</Link></>
        )}
      </p>
    </div>
  );
}
