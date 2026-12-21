'use client';

import { useEffect, useState } from 'react';
import { accountSave, onDemoTour } from '@/lib/account-save';
import { CHECK_IN_ITEMS, checkInDue, normaliseCheckIn, type CheckInItem } from '@/lib/preferences/check-in';
import { loadDeviceProfile, saveDeviceProfile } from '@/lib/preferences/device';
import { recordAnswer } from '@/lib/preferences/floor';
import { panelClass } from '@/lib/ui';
import { Action } from '@/components/ScreenKit';
import { getUsage } from '@/lib/usage-store';

/** The one-time check-in. Shown when due, gone for good once answered or put aside. */
export function CheckInCard() {
  const [show, setShow] = useState(false);
  const [ticks, setTicks] = useState<CheckInItem[]>([]);

  useEffect(() => {
    const usage = getUsage();
    const due = checkInDue({ asked: Boolean(loadDeviceProfile().checkIn), since: usage.firstSeen, visits: usage.sessions }, Date.now());
    setShow(due);
    if (!due) return;
    // An account answered once on another device is answered here too. A signed-out reader or a failed read changes nothing.
    if (onDemoTour()) return;
    let live = true;
    void fetch('/api/preferences')
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { profile?: { checkIn?: unknown } } | null) => {
        const answered = normaliseCheckIn(body?.profile?.checkIn);
        if (!live || !answered) return;
        saveDeviceProfile({ checkIn: answered });
        setShow(false);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const finish = (chosen: CheckInItem[]) => {
    const now = Date.now();
    const profile = loadDeviceProfile();
    saveDeviceProfile({
      checkIn: { at: new Date(now).toISOString(), ticks: chosen },
      answers: chosen.includes('look') ? recordAnswer(profile.answers, 'cues', 'yes', now) : profile.answers,
    });
    setShow(false);
    // With an account it is kept there too; without one the device copy is the record.
    void accountSave('/api/preferences', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ checkIn: { ticks: chosen } }) }).catch(() => undefined);
  };

  if (!show) return null;
  const toggle = (id: CheckInItem) => setTicks((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]));
  return (
    <section className={`${panelClass} space-y-3 p-4`} aria-label="Check-in">
      <h2 className="text-sm font-semibold text-ink">What would be useful from Lyra?</h2>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {CHECK_IN_ITEMS.map((item) => (
          <label key={item.id} className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-cell border px-2.5 py-2 text-sm text-ink ${ticks.includes(item.id) ? 'border-accent' : 'border-line'}`}>
            <input type="checkbox" checked={ticks.includes(item.id)} onChange={() => toggle(item.id)} />
            {item.label}
          </label>
        ))}
      </div>
      <p className="text-xs leading-snug text-ink-3">Asked once. Your ticks decide what Lyra reports on, never what to buy or sell.</p>
      {/* Side by side, sharing the width (revision 3). */}
      <div className="grid grid-cols-2 gap-[8px]">
        {/* Both quiet, Not now first, as revision 3 draws them: on Updates the Telegram card keeps the one gradient button. */}
        <Action quiet onClick={() => finish([])}>Not now</Action>
        <Action quiet className="font-semibold" onClick={() => finish(ticks)}>Done</Action>
      </div>
    </section>
  );
}
