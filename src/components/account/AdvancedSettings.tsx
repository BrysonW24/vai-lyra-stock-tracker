'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BookOpen, Flag, Gift, List, Lock, SlidersHorizontal, Target, type LucideIcon } from 'lucide-react';
import { Action, IconTile, ListCard, Notice, PlainRow } from '@/components/ScreenKit';
import { PageHeader, Sheet, TextField } from '@/components/ScreenKitForms';
import { loadsAhead } from '@/components/kitLink';
import { ActRow } from '@/components/account/ActRow';
import { Sentences } from '@/components/Sentences';
import { TOUR_REPLAY_KEY } from '@/components/ProductTour';
import { DEFAULT_LOCK, type LockSettings, hashPin, loadLock, saveLock } from '@/lib/account';
import { CHANGE_SETUP_HREF } from '@/lib/onboarding-beat';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { APP_VERSION } from '@/lib/version';

const TILE = 'grid min-h-[84px] w-full min-w-0 content-start gap-[6px] rounded-control border border-line p-[8px] transition hover:bg-well';

/** One of the four ways to get help: a picture, its name and at most a short value. The whole tile is the link. */
function HelpTile({ name, href, icon, value, onClick }: { name: string; href: string; icon: LucideIcon; value?: string; /** Home has to load afresh for the tour, so a tile with something to do first is a plain link. */ onClick?: () => void }) {
  const inside = (
    <>
      <IconTile icon={icon} group="learn" row />
      <span className="block text-sub font-semibold text-ink">{name}</span>
      {value ? <span className="block text-xs text-ink-3">{value}</span> : null}
    </>
  );
  return (
    <li className="flex min-w-0">
      {onClick ? (
        <a href={href} onClick={onClick} className={TILE}>
          {inside}
        </a>
      ) : (
        <Link href={href} prefetch={loadsAhead(href)} className={TILE}>
          {inside}
        </Link>
      )}
    </li>
  );
}

/** What the page says once the lock has been turned on or off. */
const LOCK_SAID = {
  on: { headline: 'Lock is on', line: 'Lyra asks for this PIN when it opens on this device.' },
  off: { headline: 'Lock is off', line: 'Lyra opens on this device without a PIN.' },
} as const;

/**
 * Account > Advanced as account-advanced-v3.html draws it: three settings as rows, then help as four
 * tiles. Device lock opens a sheet: the two boxes, what a forgotten PIN costs, "Turn on lock", then one
 * line and More. What a reset clears stays in sight above the button, never behind More, since on Solo
 * this device holds the only copy of the book.
 */
export function AdvancedSettings({ scanCount }: { /** null: the names could not be read. */ scanCount?: number | null }) {
  const soloMode = !isSupabaseConfigured();
  const [lock, setLock] = useState<LockSettings>(DEFAULT_LOCK);
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  /** This device would not keep the change: nothing was changed, and the button tries again. */
  const [notSaved, setNotSaved] = useState(false);
  const [said, setSaid] = useState<keyof typeof LOCK_SAID | null>(null);
  /** False until this device's lock has been read: the row says neither On nor Off before then. */
  const [lockRead, setLockRead] = useState(false);

  useEffect(() => {
    setLock(loadLock());
    setLockRead(true);
  }, []);

  function close() {
    setOpen(false);
    setPin('');
    setPinConfirm('');
    setPinError(null);
    setNotSaved(false);
  }

  async function enablePin() {
    setPinError(null);
    setNotSaved(false);
    if (!/^\d{4,6}$/.test(pin)) {
      setPinError('PIN must be 4 to 6 digits.');
      return;
    }
    if (pin !== pinConfirm) {
      setPinError('PINs do not match.');
      return;
    }
    const pinHash = await hashPin(pin);
    const next: LockSettings = { enabled: true, pinHash };
    if (!saveLock(next)) {
      setNotSaved(true);
      return;
    }
    setLock(next);
    close();
    setSaid('on');
  }

  function disablePin() {
    const next: LockSettings = { enabled: false, pinHash: null };
    if (!saveLock(next)) {
      setNotSaved(true);
      return;
    }
    setLock(next);
    close();
    setSaid('off');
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
    <div className="mx-auto max-w-xl space-y-[12px]">
      <PageHeader backHref="/account" title="Advanced" />

      {said ? <Notice headline={LOCK_SAID[said].headline} lines={[LOCK_SAID[said].line]} /> : null}

      <ListCard label="Advanced settings">
        <ActRow
          icon={Lock}
          name="Device lock"
          value={lockRead ? (lock.enabled ? 'On' : 'Off') : undefined}
          expanded={open}
          chevron
          onClick={() => {
            setSaid(null);
            setOpen(true);
          }}
        />
        <PlainRow name="Scan list" value={scanCount === null ? 'Could not be read' : scanCount ? `${scanCount} ${scanCount === 1 ? 'name' : 'names'}` : undefined} href="/settings" icon={List} chevron />
        <PlainRow name="Strategy rules" href="/settings/rules" icon={Target} chevron />
      </ListCard>

      <section aria-labelledby="advanced-help" className="terminal-panel rounded-panel">
        <h2 id="advanced-help" className="px-[16px] pb-[8px] pt-[12px] text-body font-[650] text-ink">
          Help
        </h2>
        <ul className="grid grid-cols-2 gap-[8px] px-[16px] pb-[16px]">
          <HelpTile name="How Lyra works" href="/account/how-it-works" icon={BookOpen} />
          <HelpTile name="Take the tour" href="/" icon={Flag} onClick={markTour} />
          <HelpTile name="Change my setup" href={CHANGE_SETUP_HREF} icon={SlidersHorizontal} />
          <HelpTile name="What's new" href="/whats-new" icon={Gift} value={APP_VERSION} />
        </ul>
      </section>

      {/* The drawing's foot line carries no link: How Lyra works is the first Help tile, just above. */}
      <p className="text-xs leading-relaxed text-ink-3">Research only, not financial advice.</p>

      <Sheet open={open} title="Device lock" onClose={close}>
        <div className="space-y-3">
          {notSaved ? <Notice kind="trouble" headline="Not saved" lines={['Check browser storage permissions and try again.']} /> : null}
          {lock.enabled ? (
            <Action quiet wide onClick={disablePin}>
              {notSaved ? 'Try again' : 'Turn off lock'}
            </Action>
          ) : (
            <>
              <div className="grid grid-cols-2 items-start gap-[12px]">
                <TextField
                  label="Set PIN"
                  type="password"
                  inputMode="numeric"
                  placeholder="4 to 6 digits"
                  value={pin}
                  onChange={(value) => setPin(value.replace(/\D/g, ''))}
                  input={{ autoComplete: 'off', maxLength: 6 }}
                />
                <TextField
                  label="Confirm PIN"
                  type="password"
                  inputMode="numeric"
                  placeholder="4 to 6 digits"
                  value={pinConfirm}
                  onChange={(value) => setPinConfirm(value.replace(/\D/g, ''))}
                  error={pinError}
                  input={{ autoComplete: 'off', maxLength: 6 }}
                />
              </div>
              {/* A reset wipes what this device keeps, on Solo the only copy of the book, so this stays
                  in sight, never behind More. The drawing's own line under the button says the rest. */}
              <div id="pin-forget-warning" className="text-sub text-ink-2">
                <p>If you forget it, you can reset from the lock screen.</p>
                <p>That clears what this device keeps.</p>
              </div>
              <Action block onClick={() => void enablePin()}>
                {notSaved ? 'Try again' : 'Turn on lock'}
              </Action>
            </>
          )}
          <p className="text-xs leading-relaxed text-ink-3">
            {notSaved ? 'Nothing was changed.' : <Sentences plain headline="Locks this browser only." lines={['Forgotten PINs cannot be recovered.']} />}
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
