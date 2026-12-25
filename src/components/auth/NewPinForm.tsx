'use client';

import { useRef, useState } from 'react';
import { Check, Smartphone } from 'lucide-react';
import { forgetCardChats } from '@/components/chat/card-answers';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { forgetOwner } from '@/lib/device-owner';
import { fillFromAccount } from '@/lib/own-from-account';
import { BrandLogo } from '@/components/BrandLogo';
import { Action, EmptyState, ICON, Notice } from '@/components/ScreenKit';
import { PageHeader, StepHeader, TextField } from '@/components/ScreenKitForms';
import { closeNewPin, linkIsSpent, plainPinError } from '@/lib/auth/pin-link';

const TEXT_LINK = 'inline-flex min-h-11 items-center justify-center px-3 text-sm font-semibold text-blue-info hover:underline';
const digitsOnly = (typed: string) => typed.replace(/\D/g, '').slice(0, 6);

/**
 * Choose a new PIN, step 3 of 3, and what follows (auth-forgot-pin-b-v3.html, frames 4, 5 and 9). `ready` is the
 * server's word that the emailed link was opened here and signed the reader in. The PIN is typed twice. Signing
 * out other devices is offered once the PIN is saved, never done for the reader.
 */
export function NewPinForm({ ready }: { ready: boolean }) {
  const supabase = createSupabaseBrowserClient();
  const [open, setOpen] = useState(ready && Boolean(supabase));
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [problems, setProblems] = useState<{ pin?: string; again?: string }>({});
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [others, setOthers] = useState<'in' | 'working' | 'out' | 'failed'>('in');
  const box = useRef<HTMLFormElement>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const found: typeof problems = {};
    if (pin.length < 6) found.pin = 'Your PIN is 6 digits, numbers only.';
    if (!found.pin && again !== pin) found.again = again ? 'The two PINs are not the same.' : 'Type the PIN again.';
    setProblems(found);
    const first = found.pin ? 'pin' : found.again ? 'again' : null;
    if (first) {
      box.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
      return;
    }
    if (!supabase) return;
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pin });
      if (error && linkIsSpent(error.message)) {
        closeNewPin();
        setOpen(false);
      } else if (error) setProblems({ pin: plainPinError(error.message, 'save') });
      else {
        // The same as after sign in: this device is the account's from here.
        forgetOwner();
        void fillFromAccount();
        forgetCardChats();
        closeNewPin();
        setPin('');
        setAgain('');
        setDone(true);
      }
    } catch {
      setProblems({ pin: plainPinError('', 'save') });
    }
    setSaving(false);
  }

  async function signOutOthers() {
    if (!supabase) return;
    setOthers('working');
    try {
      const { error } = await supabase.auth.signOut({ scope: 'others' });
      setOthers(error ? 'failed' : 'out');
    } catch {
      setOthers('failed');
    }
  }

  const frame = 'mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 py-3 sm:flex-none sm:rounded-panel sm:border sm:border-line sm:bg-panel sm:p-6';

  if (done) {
    const otherWords = { in: 'Still signed in', working: 'Signing them out', out: 'Signed out', failed: 'Not signed out. Try again.' }[others];
    return (
      <div className={frame}>
        <div role="status">
          <EmptyState icon={Check} line="Your PIN is changed" second="You are signed in" group="discover" />
        </div>
        <div className="flex min-h-11 items-center gap-3">
          <Smartphone aria-hidden size={ICON.body} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
          <p className="min-w-0 flex-1">
            <b className="block text-base font-semibold text-ink">Other devices</b>
            <span role="status" className="block text-sm text-ink-2">{otherWords}</span>
          </p>
        </div>
        <div className="mt-auto grid gap-2 pt-2">
          <Action block href="/">Go to Home</Action>
          {others !== 'out' && (
            <Action quiet block disabled={others === 'working'} onClick={() => void signOutOthers()}>
              Sign out other devices
            </Action>
          )}
        </div>
      </div>
    );
  }

  if (!open) {
    return (
      <div className={frame}>
        <PageHeader large title="Choose a new PIN" backHref="/auth/login" mark={<BrandLogo size={32} />} />
        <Notice kind="caution" headline="That link did not work" lines={['It may have expired or been used.', 'Open it in the browser you asked for it in.']} />
        <div className="mt-auto grid gap-2 pt-2">
          <Action block href="/auth/forgot-pin">Send a new link</Action>
          <Action quiet block href="/auth/login">Back to sign in</Action>
        </div>
      </div>
    );
  }

  const type = show ? 'text' : 'password';
  return (
    <div className={frame}>
      <PageHeader large title="Choose a new PIN" mark={<BrandLogo size={32} />} />
      <StepHeader step={3} of={3} label="Forgot your PIN" />
      <form ref={box} onSubmit={save} noValidate className="flex flex-1 flex-col gap-3">
        <TextField
          label={<>New PIN<span className="sr-only"> (6 digits, numbers only)</span></>}
          type={type}
          inputMode="numeric"
          placeholder="6 digits"
          hint="6 digits, numbers only"
          value={pin}
          onChange={(typed) => { setPin(digitsOnly(typed)); if (problems.pin) setProblems((was) => ({ ...was, pin: undefined })); }}
          error={problems.pin}
          input={{ name: 'pin', autoComplete: 'new-password', pattern: '[0-9]*' }}
        />
        <TextField
          label="Type it again"
          type={type}
          inputMode="numeric"
          placeholder="6 digits"
          value={again}
          onChange={(typed) => { setAgain(digitsOnly(typed)); if (problems.again) setProblems((was) => ({ ...was, again: undefined })); }}
          error={problems.again}
          input={{ name: 'again', autoComplete: 'new-password', pattern: '[0-9]*' }}
        />
        <div className="mt-auto grid gap-2 pt-2">
          <Action type="submit" block disabled={saving}>
            {saving ? 'Saving' : 'Save PIN'}
          </Action>
          <button type="button" aria-pressed={show} className={TEXT_LINK} onClick={() => setShow((value) => !value)}>
            {show ? 'Hide the digits' : 'Show the digits'}
          </button>
        </div>
      </form>
    </div>
  );
}
