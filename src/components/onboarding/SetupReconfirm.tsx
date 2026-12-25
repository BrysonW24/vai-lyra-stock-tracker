'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Sentences } from '@/components/Sentences';
import { useModalDialog } from '@/components/useModalDialog';
import { OperatorProfileForm } from '@/components/onboarding/OperatorProfileForm';
import { holdTimeOf } from '@/lib/hold-time';
import { OLD_PRESELECTED, type OperatorProfile } from '@/lib/onboarding';

/**
 * Row 299: an account whose saved answers equal the old pre-selected set is shown the questions once
 * more, with nothing pre-selected. Saving or skipping is remembered on the account.
 *
 * Only that exact set opens this, so what is saved now is known, but not whether the reader chose it: the question says it.
 * "Not sure yet" names no time frame, so saving it empties the pre-picked "Daily" and Ask is never told it.
 */
export function SetupReconfirm() {
  const pathname = usePathname();
  const [profile, setProfile] = useState<OperatorProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // "Have you traded before?" was never pre-picked: when it is filled in, it is the reader's own answer.
  const [ownTraded, setOwnTraded] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await fetch('/api/onboarding/reconfirm');
        const body = res.ok ? ((await res.json()) as { ask?: boolean; tradedBefore?: 'yes' | 'no' }) : null;
        if (live && body?.ask) {
          setProfile(body.tradedBefore ? { tradedBefore: body.tradedBefore } : {});
          setOwnTraded(Boolean(body.tradedBefore));
        }
      } catch {
        /* not asked this load; the next one tries again */
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const done = async () => {
    // Closed either way: if the mark does not save, it asks again on a later visit.
    await fetch('/api/onboarding/reconfirm', { method: 'POST' }).catch(() => null);
    setProfile(null);
  };

  // Setup has its own copy of these questions, so this stays out of its way.
  const open = profile !== null && !pathname.startsWith('/onboarding');
  useModalDialog({ open, container: panel, onEscape: () => void done() });

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    const res = await fetch('/api/onboarding', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile, ...(holdTimeOf(profile) === 'unsure' ? { timeframeNotSure: true } : {}) }) }).catch(() => null);
    const body = res?.ok ? ((await res.json().catch(() => null)) as { ok?: boolean } | null) : null;
    if (body?.ok) await done();
    else setFailed(true);
    setSaving(false);
  };

  if (!open || !profile) return null;
  return (
    <div ref={panel} role="dialog" aria-modal="true" aria-label="Check your setup answers" className="fixed inset-0 z-[60] overflow-y-auto bg-panel-deep p-4">
      <div className="mx-auto w-full max-w-xl space-y-3 pb-10">
        <p className="text-sm text-ink-2">
          <Sentences
            plain
            headline="Setup used to arrive with these answers already picked, so Lyra cannot tell whether yours were your own choice."
            lines={[
              ...(ownTraded ? ['Whether you have traded before is your own saved answer, so it is already filled in.'] : []),
              'Please answer once more.',
              'You will not be asked again for this.',
            ]}
          />
        </p>
        <OperatorProfileForm profile={profile} onChange={setProfile} onNext={() => void save()} nextLabel={saving ? 'Saving...' : 'Save answers'} holdPictures savedNow={OLD_PRESELECTED} />
        {failed && (
          <p role="alert" className="text-sm text-negative-soft">
            <Sentences plain headline="Your answers did not save." lines={['Check your connection and try again.']} />
          </p>
        )}
        <button type="button" onClick={() => void done()} disabled={saving} className="min-h-11 w-full text-sm text-ink-2 underline underline-offset-2">
          Skip
        </button>
      </div>
    </div>
  );
}
