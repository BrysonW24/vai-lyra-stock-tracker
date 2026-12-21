"use client";

import { Action, Notice, Tag, TextAction } from "@/components/ScreenKit";
import { useCallback, useEffect, useId, useState } from "react";
import {
  WEEK,
  loadScheduleSettings,
  savedLine,
  saveScheduleSettings,
  slotChoices,
  slotNote,
  wallClock,
  type LoadResult,
  type SaveResult,
  type ScheduleForm,
} from "@/lib/preferences/schedule-settings";
import { DEFAULT_SCHEDULE, type Slot } from "@/lib/preferences/schedule";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { deviceTimezone } from "@/lib/timezone";
import {
  PageHeader,
  SwitchRow,
  compactFieldClass,
  fieldLabelClass,
} from "@/components/ScreenKitForms";
import { TelegramTimes } from "@/components/notifications/TelegramTimes";

/**
 * Message times, drawn as account-schedule.html: a card for Morning and one for Evening (a time and
 * the seven days under it), the Quiet hours switch, From and Until, then Save. Each control is the one
 * that was here before, so what is saved and where it is kept do not change.
 */

const control = `${compactFieldClass} disabled:cursor-not-allowed disabled:opacity-50`;
const card = "terminal-panel rounded-panel p-4";
const cardTitle = "text-body font-[650] text-ink";
const muted = "text-sub text-ink-3";

const SLOT_LABELS: Record<Slot, string> = {
  morning: "Morning",
  evening: "Evening",
};
const DAYS_KEY: Record<Slot, "morningDays" | "days"> = {
  morning: "morningDays",
  evening: "days",
};

/** "Australia/Sydney" reads "Sydney". */
const placeOf = (zone: string) =>
  (zone.split("/").pop() ?? zone).replaceAll("_", " ");

function SlotCard({
  slot,
  form,
  change,
  notSendingYet,
}: {
  slot: Slot;
  form: ScheduleForm;
  change: (patch: Partial<ScheduleForm>) => void;
  notSendingYet: boolean;
}) {
  const titleId = useId();
  const key = DAYS_KEY[slot];
  const note = slotNote(form, slot);
  return (
    <section className={`${card} space-y-[12px]`}>
      <div className="flex items-center justify-between gap-3">
        <h2 id={titleId} className={cardTitle}>
          {SLOT_LABELS[slot]}
        </h2>
        {notSendingYet ? <Tag kind="caution">Not sending yet</Tag> : null}
      </div>
      <div>
        <select
          id={`slot-${slot}`}
          aria-labelledby={titleId}
          className={control}
          value={form[slot] ?? ""}
          onChange={(event) => change({ [slot]: event.target.value || null })}
        >
          <option value="">Off</option>
          {slotChoices(slot, form[slot]).map((time) => (
            <option key={time} value={time}>
              {wallClock(time)}
            </option>
          ))}
        </select>
        {note ? <p className={`mt-[4px] ${muted}`}>{note}</p> : null}
      </div>
      <fieldset>
        <legend className="sr-only">{`${SLOT_LABELS[slot]} days`}</legend>
        {/* Four across on a phone: seven across made each day narrower than 44px. */}
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {WEEK.map((day) => {
            const on = form[key].includes(day.id);
            return (
              <button
                key={day.id}
                type="button"
                aria-pressed={on}
                aria-label={day.long}
                onClick={() =>
                  change({
                    [key]: on
                      ? form[key].filter((id) => id !== day.id)
                      : [...form[key], day.id].sort(),
                  })
                }
                className={`min-h-[44px] whitespace-nowrap rounded-full border text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
                  on
                    ? "border-transparent bg-blue-tint font-semibold text-blue-info"
                    : "border-line-strong bg-panel text-ink-2"
                }`}
              >
                {day.short}
              </button>
            );
          })}
        </div>
        {form[key].length === 0 ? (
          <p className={`mt-[4px] ${muted}`}>
            No days picked, so nothing is scheduled.
          </p>
        ) : null}
      </fieldset>
    </section>
  );
}

export function SchedulePicker() {
  const accounts = isSupabaseConfigured();
  const [loaded, setLoaded] = useState<LoadResult | null>(null);
  const [form, setForm] = useState<ScheduleForm | null>(null);
  const [saved, setSaved] = useState<SaveResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [whySaturday, setWhySaturday] = useState(false);

  const load = useCallback(async () => {
    setLoaded(null);
    const result = await loadScheduleSettings(accounts);
    setLoaded(result);
    setForm(result.status === "ready" ? result.form : null);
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

  const fixed = loaded?.status === "ready" && loaded.briefingsOnly;
  const zone = fixed
    ? "Australia/Sydney"
    : (typeof window !== "undefined" && deviceTimezone()) ||
      DEFAULT_SCHEDULE.timezone;
  const failed = Boolean(saved && (saved.failed || saved.deviceOk === false));

  return (
    <div className="mx-auto max-w-xl space-y-[12px]">
      <PageHeader
        backHref="/account"
        title="Message times"
        sub={
          accounts
            ? undefined
            : "Solo does not send messages. You can save these preferences on this device."
        }
      />

      {loaded === null && <p className={muted}>Loading your schedule...</p>}

      {loaded?.status === "unavailable" && (
        <section
          aria-label="Schedule: data unavailable"
          className="space-y-[12px]"
        >
          <Notice
            kind="trouble"
            headline="Schedule: data unavailable"
            lines={[
              "Lyra could not read what you have saved, so nothing is shown and nothing will be overwritten.",
            ]}
          />
          <Action quiet wide onClick={() => void load()}>
            Try again
          </Action>
        </section>
      )}

      {loaded?.status === "ready" && form && loaded.signedOut && (
        <div data-testid="schedule-signed-out" className="space-y-[8px]">
          <Notice
            kind="caution"
            headline="Sign in to choose when Lyra writes to you."
            lines={[
              "The settings below are switched off until you do.",
              "Nothing on this page is saved while you are signed out.",
            ]}
          />
          <Action quiet wide href="/auth/login">
            Sign in
          </Action>
        </div>
      )}

      {loaded?.status === "ready" && form && (
        // Signed out on an account deployment, every control below is switched off: there is nowhere to keep it.
        <fieldset
          disabled={loaded.signedOut}
          className="m-0 min-w-0 space-y-[12px] border-0 p-0"
        >
          {fixed ? (
            <TelegramTimes />
          ) : (
            <>
              <SlotCard
                slot="morning"
                form={form}
                change={change}
                notSendingYet={accounts}
              />
              <SlotCard
                slot="evening"
                form={form}
                change={change}
                notSendingYet={accounts}
              />
            </>
          )}

          <section
            aria-label="Quiet hours"
            className="terminal-panel rounded-panel px-4"
          >
            <ul>
              <SwitchRow
                name="Quiet hours"
                second={
                  fixed
                    ? "Briefings are skipped in these hours"
                    : `Alerts wait until ${wallClock(form.quietEnd)}`
                }
                checked={form.quietHoursEnabled}
                onChange={(on) => change({ quietHoursEnabled: on })}
              />
            </ul>
          </section>

          {form.quietHoursEnabled && (
            <section
              aria-label="Quiet hours times"
              className={`${card} grid grid-cols-2 gap-3`}
            >
              {(
                [
                  ["quietStart", "From"],
                  ["quietEnd", "Until"],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="min-w-0">
                  <label htmlFor={key} className={fieldLabelClass}>
                    {label}
                  </label>
                  <input
                    id={key}
                    type="time"
                    className={control}
                    value={form[key]}
                    onChange={(event) =>
                      event.target.value &&
                      change({ [key]: event.target.value })
                    }
                  />
                </div>
              ))}
              {/* Someone could expect silence: the scheduled reads are not held (briefings-only skips them instead). */}
              {fixed || !accounts || loaded.signedOut ? null : (
                <p className={`${muted} col-span-2`}>
                  Scheduled summaries still arrive in these hours.
                </p>
              )}
            </section>
          )}

          {/* Where a save goes. Once one has worked, the line under Save says so, and this would repeat it.
              Signed out nothing is saved, as the notice at the top says. */}
          {(saved && !failed) || loaded.signedOut ? null : (
            <div className="space-y-[4px]">
              {loaded.storedZone && loaded.storedZone !== zone ? (
                <p
                  className={muted}
                >{`Saving moves your times from ${loaded.storedZone.replaceAll("_", " ")}.`}</p>
              ) : null}
              <p className={muted}>
                {fixed
                  ? "Quiet hours are kept with your account."
                  : loaded.timesFrom === "account" &&
                        loaded.quietFrom === "account"
                      ? "Kept with your account."
                      : loaded.quietFrom === "account"
                        ? "Quiet hours are kept with your account. Times and days are on this device only."
                        : "Saved on this device only."}
              </p>
            </div>
          )}

          {failed && saved ? (
            <Notice
              kind="trouble"
              headline={
                fixed
                  ? "Quiet hours not saved"
                  : saved.failed
                    ? "Not saved to your account"
                    : "Not saved"
              }
              lines={[
                fixed
                  ? "Could not save quiet hours, please try again."
                  : savedLine(saved),
              ]}
            />
          ) : null}

          <Action block onClick={() => void save()} disabled={saving}>
            {saving ? "Saving..." : failed ? "Try again" : "Save"}
          </Action>
          <p role="status" className="text-sub text-positive">
            {saved && !failed
              ? fixed
                ? "Quiet hours saved."
                : savedLine(saved)
              : ""}
          </p>

          <div className="space-y-[4px]">
            <p
              className="text-xs leading-relaxed text-ink-3"
              data-testid="schedule-zone"
            >
              {`${placeOf(zone)} time.`}
              {accounts ? " Urgent safety messages always arrive." : ""}
              {fixed ? null : (
                <>
                  {" "}
                  <TextAction
                    label="Why Saturday?"
                    onClick={() => setWhySaturday((open) => !open)}
                  />
                </>
              )}
            </p>
            {whySaturday && !fixed ? (
              <p className={muted}>
                Saturday is on by default because Saturday morning in Sydney is
                when Friday&apos;s US session is reported.
              </p>
            ) : null}
          </div>
        </fieldset>
      )}
    </div>
  );
}
