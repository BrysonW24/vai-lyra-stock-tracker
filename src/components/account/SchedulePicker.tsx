'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  WEEK,
  loadScheduleSettings,
  savedLine,
  saveScheduleSettings,
  slotChoices,
  slotNote,
  type LoadResult,
  type SaveResult,
  type ScheduleForm,
} from '@/lib/preferences/schedule-settings';
import { DEFAULT_SCHEDULE, type Slot } from '@/lib/preferences/schedule';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { deviceTimezone } from '@/lib/timezone';
import { PageHeader, compactFieldClass } from '@/components/ScreenKitForms';
import { TelegramTimes } from '@/components/notifications/TelegramTimes';

const control = `${compactFieldClass} disabled:cursor-not-allowed disabled:opacity-50`;
const heading = 'text-body font-semibold text-ink';
const panel = 'terminal-panel space-y-3 rounded-panel p-4';
const note = 'text-sm leading-relaxed text-ink-2';

const SLOT_LABELS: Record<Slot, string> = { morning: 'Morning', evening: 'Evening' };

export function SchedulePicker() {
  const accounts = isSupabaseConfigured();
  const [loaded, setLoaded] = useState<LoadResult | null>(null);
  const [form, setForm] = useState<ScheduleForm | null>(null);
  const [saved, setSaved] = useState<SaveResult | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoaded(null);
    const result = await loadScheduleSettings(accounts);
    setLoaded(result);
    setForm(result.status === 'ready' ? result.form : null);
  }, [accounts]);

  useEffect(() => {
    void load();
  }, [load]);

  // A "Saved" line belongs to what was saved: any change takes it away.
  const change = (patch: Partial<ScheduleForm>) => {
    setSaved(null);
    setForm((current) => (current ? { ...current, ...patch } : current));
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    setSaved(await saveScheduleSettings(form, accounts, fetch, Boolean(fixed)));
    setSaving(false);
  };

  const fixed = loaded?.status === 'ready' && loaded.briefingsOnly;
  const zone = fixed ? 'Australia/Sydney' : (typeof window !== 'undefined' && deviceTimezone()) || DEFAULT_SCHEDULE.timezone;

  return (
    <div className="space-y-3">
      <PageHeader title="Message schedule"
        sub={accounts ? undefined : 'Solo does not send messages. You can save these preferences on this device.'} />

      {loaded === null && <p className={note}>Loading your schedule...</p>}

      {loaded?.status === 'unavailable' && (
        <section className={panel}>
          <p className="text-sm font-semibold text-ink-title">Schedule: data unavailable</p>
          <p className={note}>Lyra could not read what you have saved, so nothing is shown and nothing will be overwritten.</p>
          <button type="button" onClick={() => void load()} className="min-h-[44px] rounded-cell border border-line-strong px-4 text-sm font-semibold text-ink-title">
            Try again
          </button>
        </section>
      )}

      {loaded?.status === 'ready' && form && loaded.signedOut && (
        <div role="status" data-testid="schedule-signed-out" className="rounded-cell border border-accent-border bg-accent-tint p-3">
          <p className="text-sm font-semibold text-ink">Sign in to choose when Lyra writes to you.</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-2">The settings below are switched off until you do. Nothing on this page is saved while you are signed out.</p>
          <Link prefetch={false} href="/auth/login" className="mt-2 inline-flex min-h-11 items-center rounded-cell border border-line-strong bg-panel px-4 text-sm font-semibold text-ink-title transition hover:border-accent hover:text-accent">
            Sign in
          </Link>
        </div>
      )}

      {loaded?.status === 'ready' && form && (
        // Signed out on an account deployment, every control below is switched off: there is nowhere to keep it.
        <fieldset disabled={loaded.signedOut} className="m-0 min-w-0 space-y-3 border-0 p-0">
          {fixed ? <TelegramTimes /> : (
          <section className={panel}>
            <h2 className={heading}>Morning and evening</h2>
            {accounts && <p className={note}>Lyra does not send at these times yet. Your choice is kept for when it does.</p>}
            <p className={note} data-testid="schedule-zone">Times are in {zone.replaceAll('_', ' ')}, this device&apos;s time zone.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {(['morning', 'evening'] as const).map((slot) => (
                <div key={slot}>
                  <label htmlFor={`slot-${slot}`} className="mb-1 block text-sm font-medium text-ink">
                    {SLOT_LABELS[slot]}
                  </label>
                  <select
                    id={`slot-${slot}`}
                    className={control}
                    value={form[slot] ?? ''}
                    onChange={(event) => change({ [slot]: event.target.value || null })}
                  >
                    <option value="">Off</option>
                    {slotChoices(slot, form[slot]).map((time) => (
                      <option key={time} value={time}>
                        {time}
                      </option>
                    ))}
                  </select>
                  {slotNote(form, slot) && <p className="mt-1 text-sm text-ink-3">{slotNote(form, slot)}</p>}
                </div>
              ))}
            </div>

            {(
              [
                ['morningDays', 'Morning days'],
                ['days', 'Evening days'],
              ] as const
            ).map(([key, legend]) => (
              <fieldset key={key}>
                <legend className="mb-1 text-sm font-medium text-ink">{legend}</legend>
                {key === 'morningDays' && (
                  <p className="mb-1 text-sm text-ink-3">Saturday is on by default because Saturday morning in Sydney is when Friday&apos;s US session is reported.</p>
                )}
                {/* Four across on a phone: seven across made each day narrower than 44px. */}
                <div className="grid grid-cols-4 gap-1 sm:grid-cols-7">
                  {WEEK.map((day) => {
                    const on = form[key].includes(day.id);
                    return (
                      <button
                        key={day.id}
                        type="button"
                        aria-pressed={on}
                        aria-label={day.long}
                        onClick={() => change({ [key]: on ? form[key].filter((id) => id !== day.id) : [...form[key], day.id].sort() })}
                        className={`min-h-[44px] whitespace-nowrap rounded-cell border text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
                          on ? 'border-blue bg-blue-tint text-blue-info' : 'border-line text-ink-3'
                        }`}
                      >
                        {day.short}
                      </button>
                    );
                  })}
                </div>
                {form[key].length === 0 && <p className="mt-1 text-sm text-ink-3">No days picked, so nothing is scheduled.</p>}
              </fieldset>
            ))}
          </section>
          )}

          <section className={panel}>
            <h2 className={heading}>Quiet hours</h2>
            <label className="flex min-h-[44px] items-center gap-2 text-sm font-medium text-ink">
              <input
                type="checkbox"
                className="h-5 w-5 accent-blue-focus disabled:opacity-50"
                checked={form.quietHoursEnabled}
                onChange={(event) => change({ quietHoursEnabled: event.target.checked })}
              />
              Keep quiet hours, every day
            </label>
            {form.quietHoursEnabled && (
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    ['quietStart', 'From'],
                    ['quietEnd', 'Until'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="min-w-0">
                    <label htmlFor={key} className="mb-1 block text-sm font-medium text-ink">
                      {label}
                    </label>
                    <input
                      id={key}
                      type="time"
                      className={control}
                      value={form[key]}
                      onChange={(event) => event.target.value && change({ [key]: event.target.value })}
                    />
                  </div>
                ))}
              </div>
            )}
            {accounts && (
              <p className={note}>{fixed ? 'Lyra skips briefings during quiet hours in Sydney.' : 'Instant alerts in this window are held for your daily summary. Scheduled summaries and urgent safety messages still arrive.'}</p>
            )}
          </section>

          <section className={panel}>
            <p className={note}>
              {loaded.storedZone && loaded.storedZone !== zone && ` Saving moves your times from ${loaded.storedZone.replaceAll('_', ' ')}.`}
            </p>
            <p className={note}>
              {fixed ? 'Quiet hours are kept with your account.' : loaded.signedOut
                ? 'Nothing is saved while you are signed out.'
                : loaded.timesFrom === 'account' && loaded.quietFrom === 'account'
                ? 'Kept with your account.'
                : loaded.quietFrom === 'account'
                  ? 'Quiet hours are kept with your account. Times and days are on this device only.'
                  : 'Saved on this device only.'}
            </p>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="min-h-[44px] w-full rounded-control bg-blue px-4 text-body font-semibold text-white disabled:opacity-40 sm:w-auto"
            >
              {saving ? 'Saving...' : 'Save schedule'}
            </button>
            <p role="status" className={`text-sm ${saved?.failed || saved?.deviceOk === false ? 'text-negative' : 'text-positive'}`}>
              {saved ? fixed ? saved.failed ? 'Could not save quiet hours, please try again.' : 'Quiet hours saved.' : savedLine(saved) : ''}
            </p>
          </section>
        </fieldset>
      )}
    </div>
  );
}
