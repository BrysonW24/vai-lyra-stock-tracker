'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { OperatorProfileForm } from '@/components/onboarding/OperatorProfileForm';
import type { OperatorProfile } from '@/lib/onboarding';

/**
 * Row 299: an account whose saved answers equal the old pre-selected set is shown the questions once
 * more, with nothing pre-selected. Saving or skipping is remembered on the account.
 */
export function SetupReconfirm() {
  const pathname = usePathname();
  const [profile, setProfile] = useState<OperatorProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await fetch('/api/onboarding/reconfirm');
        const body = res.ok ? ((await res.json()) as { ask?: boolean; tradedBefore?: 'yes' | 'no' }) : null;
        if (live && body?.ask) setProfile(body.tradedBefore ? { tradedBefore: body.tradedBefore } : {});
      } catch {
        /* not asked this load; the next one tries again */
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  // Setup has its own copy of these questions, so this stays out of its way.
  if (!profile || pathname.startsWith('/onboarding')) return null;

  const done = async () => {
    // Closed either way: if the mark does not save, it asks again on a later visit.
    await fetch('/api/onboarding/reconfirm', { method: 'POST' }).catch(() => null);
    setProfile(null);
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    const res = await fetch('/api/onboarding', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile }) }).catch(() => null);
    const body = res?.ok ? ((await res.json().catch(() => null)) as { ok?: boolean } | null) : null;
    if (body?.ok) await done();
    else setFailed(true);
    setSaving(false);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Check your setup answers" className="fixed inset-0 z-[60] overflow-y-auto bg-panel-deep p-4">
      <div className="mx-auto w-full max-w-xl space-y-3 pb-10">
        <p className="text-sm text-ink-2">
          Setup used to arrive with these answers already picked, so Lyra cannot tell whether yours were your own choice. Please answer once more. You will not be asked
          again for this.
        </p>
        <OperatorProfileForm profile={profile} onChange={setProfile} onNext={() => void save()} nextLabel={saving ? 'Saving...' : 'Save answers'} />
        {failed && (
          <p role="alert" className="text-sm text-negative-soft">
            Your answers did not save. Check your connection and try again.
          </p>
        )}
        <button type="button" onClick={() => void done()} disabled={saving} className="min-h-11 w-full text-sm text-ink-2 underline underline-offset-2">
          Skip for now
        </button>
      </div>
    </div>
  );
}
