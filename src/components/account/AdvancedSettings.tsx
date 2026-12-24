'use client';

import { useEffect, useState } from 'react';
import { BookOpen, Flag, Gift, List, Lock, SlidersHorizontal, Target } from 'lucide-react';
import { Action, ListCard, PlainRow } from '@/components/ScreenKit';
import { PageHeader, Sheet, fieldLabelClass, compactFieldClass } from '@/components/ScreenKitForms';
import { ActRow } from '@/components/account/ActRow';
import { Sentences } from '@/components/Sentences';
import { TOUR_REPLAY_KEY } from '@/components/ProductTour';
import { DEFAULT_LOCK, type LockSettings, hashPin, loadLock, saveLock } from '@/lib/account';
import { CHANGE_SETUP_HREF } from '@/lib/onboarding-beat';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { APP_VERSION } from '@/lib/version';

const inputClass = compactFieldClass;

/** One sentence to a line. */
function Lines({ lines }: { lines: string[] }) {
  return (
    <>
      {lines.map((line) => (
        <span key={line} className="block">
          {line}
        </span>
      ))}
    </>
  );
}

/**
 * Account > Advanced as account-advanced.html draws it: the rarely used things, each one row. Device
 * lock opens a sheet with the same PIN fields and checks it had as a panel; the other rows go where
 * the panel's links went, plus the tour and the release notes from the account menu. The sheet is the
 * drawing's too: the two boxes, "Turn on lock", then one line and More. What the panel said about
 * sign-in and the stored hash is behind More; what a reset clears stays in sight above the button.
 */
export function AdvancedSettings({ scanCount }: { scanCount?: number }) {
  const soloMode = !isSupabaseConfigured();
  const [lock, setLock] = useState<LockSettings>(DEFAULT_LOCK);
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string[] | null>(null);
  const [lockNote, setLockNote] = useState<string[] | null>(null);

  useEffect(() => {
    setLock(loadLock());
  }, []);

  function close() {
    setOpen(false);
    setPin('');
    setPinConfirm('');
    setPinError(null);
  }

  async function enablePin() {
    setPinError(null);
    if (!/^\d{4,6}$/.test(pin)) {
      setPinError(['PIN must be 4-6 digits.']);
      return;
    }
    if (pin !== pinConfirm) {
      setPinError(['PINs do not match.']);
      return;
    }
    const pinHash = await hashPin(pin);
    const next: LockSettings = { enabled: true, pinHash };
    if (!saveLock(next)) {
      setPinError(['Could not save the PIN on this device.', 'Check browser storage permissions.']);
      return;
    }
    setLock(next);
    close();
    setLockNote(['Local lock enabled.', 'You will be asked for this PIN when Lyra opens on this device.']);
    setTimeout(() => setLockNote(null), 4000);
  }

  function disablePin() {
    const next: LockSettings = { enabled: false, pinHash: null };
    if (!saveLock(next)) {
      setPinError(['Could not update the local lock.', 'Check browser storage permissions.']);
      return;
    }
    setLock(next);
    close();
    setLockNote(['Local lock removed.']);
    setTimeout(() => setLockNote(null), 3000);
  }

  /** As the account menu's Take the tour: Home opens the tour once when it next loads. The row is a link to Home. */
  function markTour() {
    try {
      window.localStorage.setItem(TOUR_REPLAY_KEY, 'true');
    } catch {
      // The link still takes the reader Home if this device blocks storage.
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-2.5">
      <PageHeader backHref="/account" title="Advanced" />

      <ListCard label="Advanced settings">
        <ActRow
          icon={Lock}
          group="learn"
          name="Device lock"
          value={lock.enabled ? 'On' : 'Off'}
          expanded={open}
          chevron
          onClick={() => setOpen(true)}
        />
        <PlainRow name="Scan list" value={scanCount ? `${scanCount} ${scanCount === 1 ? 'name' : 'names'}` : undefined} href="/settings" icon={List} group="research" chevron />
        <PlainRow name="Strategy rules" href="/settings/rules" icon={Target} group="research" chevron />
      </ListCard>

      <ListCard title="Help">
        <PlainRow name="How Lyra works" href="/account/how-it-works" icon={BookOpen} group="learn" chevron />
        <ActRow icon={Flag} group="learn" name="Take the tour" href="/" onClick={markTour} chevron />
        <PlainRow name="Change my setup" href={CHANGE_SETUP_HREF} icon={SlidersHorizontal} group="learn" chevron />
        <PlainRow name="What's new" value={APP_VERSION} href="/whats-new" icon={Gift} group="learn" chevron />
      </ListCard>

      {/* The drawing's foot line carries no link: How Lyra works is the first Help row, just above. */}
      <p className="text-xs leading-relaxed text-ink-3">Research only, not financial advice.</p>

      {lockNote && (
        <p role="status" className="terminal-panel rounded-panel border-positive/40 px-4 py-2 text-xs text-positive">
          <Lines lines={lockNote} />
        </p>
      )}

      <Sheet open={open} title="Device lock" onClose={close}>
        <div className="space-y-3">
          {lock.enabled ? (
            <Action quiet wide onClick={disablePin}>
              Turn off lock
            </Action>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={fieldLabelClass} htmlFor="acct-pin">
                    Set PIN
                  </label>
                  <input
                    id="acct-pin"
                    inputMode="numeric"
                    autoComplete="off"
                    type="password"
                    maxLength={6}
                    className={inputClass}
                    value={pin}
                    placeholder="4-6 digits"
                    onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
                  />
                </div>
                <div>
                  <label className={fieldLabelClass} htmlFor="acct-pin-confirm">
                    Confirm PIN
                  </label>
                  <input
                    id="acct-pin-confirm"
                    inputMode="numeric"
                    autoComplete="off"
                    type="password"
                    maxLength={6}
                    className={inputClass}
                    value={pinConfirm}
                    placeholder="4-6 digits"
                    onChange={(event) => setPinConfirm(event.target.value.replace(/\D/g, ''))}
                  />
                </div>
              </div>
              {/* A reset wipes what this device keeps, on Solo the only copy of the book, so this stays
                  in sight, never behind More. The drawing's own line under the button says the rest. */}
              <div id="pin-forget-warning" className="text-sub text-ink-2">
                <p>If you forget it, you can reset from the lock screen.</p>
                <p>That clears what this device keeps.</p>
              </div>
              <Action block onClick={() => void enablePin()}>
                Turn on lock
              </Action>
            </>
          )}
          {pinError && (
            <p role="alert" className="text-xs text-negative">
              <Lines lines={pinError} />
            </p>
          )}
          <p className="text-xs leading-relaxed text-ink-3">
            <Sentences plain headline="Locks this browser only." lines={['Forgotten PINs cannot be recovered.']} />
          </p>
          <details>
            <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-medium text-blue-info [&::-webkit-details-marker]:hidden">
              More
            </summary>
            <div className="pb-1 text-xs leading-relaxed text-ink-2">
              {soloMode ? <p>Not account-level security.</p> : <p>It is not how you sign in, and it is not account-level security.</p>}
              <p>The PIN is stored as a one-way hash in this browser only.</p>
            </div>
          </details>
        </div>
      </Sheet>
    </div>
  );
}
