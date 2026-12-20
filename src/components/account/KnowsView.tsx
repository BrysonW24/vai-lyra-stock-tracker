'use client';

import { useCallback, useEffect, useState } from 'react';
import { ActRow } from '@/components/account/ActRow';
import { MemoryPanel } from '@/components/account/MemoryPanel';
import { Action as KitAction, ListCard, Notice, PlainRow } from '@/components/ScreenKit';
import { clearOnDevice, deviceAiSection, deviceSections } from '@/lib/knows/device';
import type { Action, ClearItem, KnowsSection } from '@/lib/knows/sections';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { SettingsLoading } from '@/components/account/SettingsLoading';
import { PageHeader } from '@/components/ScreenKitForms';

const button = 'inline-flex min-h-11 items-center justify-center rounded-cell border px-3 text-sm font-semibold disabled:opacity-40';

type Loaded = { status: 'ready'; signedIn: boolean; sections: KnowsSection[] } | { status: 'unavailable' } | null;

async function readSections(accounts: boolean): Promise<Loaded> {
  if (!accounts) return { status: 'ready', signedIn: false, sections: deviceSections() };
  try {
    const response = await fetch('/api/account/knows', { cache: 'no-store' });
    const body = (await response.json()) as { ok?: boolean; demo?: boolean; sections?: KnowsSection[] };
    if (response.status === 401 || body.demo) return { status: 'ready', signedIn: false, sections: deviceSections() };
    if (!response.ok || !body.ok || !body.sections) return { status: 'unavailable' };
    return { status: 'ready', signedIn: true, sections: [...body.sections, deviceAiSection()] };
  } catch {
    return { status: 'unavailable' };
  }
}

export function KnowsView() {
  const accounts = isSupabaseConfigured();
  const [loaded, setLoaded] = useState<Loaded>(null);
  const [asking, setAsking] = useState<ClearItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ item: ClearItem; ok: boolean } | null>(null);

  const load = useCallback(async () => setLoaded(await readSections(accounts)), [accounts]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (section: KnowsSection, item: ClearItem) => {
    setBusy(true);
    let ok = false;
    if (section.home === 'device') {
      ok = clearOnDevice(item);
    } else {
      try {
        const response = await fetch('/api/account/knows', {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ item }),
        });
        ok = response.ok && ((await response.json()) as { ok?: boolean }).ok === true;
        if (ok) clearOnDevice(item);
      } catch {
        ok = false;
      }
    }
    await load();
    setBusy(false);
    setAsking(null);
    setNotice({ item, ok });
  };

  // An account site with nobody signed in: there is nothing of theirs to download or delete here.
  const signedOut = accounts && loaded?.status === 'ready' && !loaded.signedIn;

  const sectionOf: Record<ClearItem, KnowsSection['id']> = { setup: 'setup', noticed: 'noticed', capture: 'noticed' };

  const takeLines = signedOut
    ? ['Sign in to download what your account holds, or to delete it.']
    : accounts
      ? ['Download what your account holds, or delete the account from the account page.']
      : ['Everything here lives in this browser.', 'You can wipe it from the settings page.'];

  // account-knows.html: each thing Lyra holds is a card of rows, its edit links as rows under it,
  // in the Account hub's centred column.
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <PageHeader backHref="/account" title="What Lyra knows about you" sub="Your saved answers, activity and preferences." />

      {loaded === null && <SettingsLoading rows={4} label="Loading what Lyra knows about you" />}

      {loaded?.status === 'unavailable' && (
        <div className="space-y-2">
          <Notice kind="trouble" headline="Your account: data unavailable" lines={['Lyra could not read what your account holds.']} />
          <KitAction quiet onClick={() => void load()}>
            Try again
          </KitAction>
        </div>
      )}

      {loaded?.status === 'ready' &&
        loaded.sections.map((section) => (
          <section key={section.id} className="terminal-panel rounded-panel px-4" aria-labelledby={`knows-${section.id}`}>
            <div className="pb-1 pt-3">
              <h2 id={`knows-${section.id}`} className="text-body font-[650] text-ink">
                {section.title}
              </h2>
              <p className="text-xs text-ink-3">{section.home === 'account' ? 'Your account' : 'This device only'}</p>
            </div>
            <ul>
              {section.state === 'unavailable' ? (
                <li className="border-b border-line py-2.5 text-sm text-negative last:border-b-0">Data unavailable.</li>
              ) : section.facts.length === 0 ? (
                <li className="border-b border-line py-2.5 text-sm text-ink-2 last:border-b-0">{section.empty}</li>
              ) : (
                section.facts.map((fact) => (
                  <li
                    key={fact.label}
                    className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-b border-line py-2 text-sub [overflow-wrap:anywhere] last:border-b-0"
                  >
                    <span className="text-ink-3">{fact.label}</span>
                    <span className="min-w-0 break-words text-right text-ink">{fact.value}</span>
                  </li>
                ))
              )}
              {section.links.map((link) => (
                <PlainRow key={link.href} name={link.label} href={link.href} chevron />
              ))}
              {section.actions?.map((action: Action) => (
                <ActRow
                  key={action.item}
                  name={action.label}
                  expanded={asking === action.item}
                  onClick={() => {
                    setNotice(null);
                    setAsking(action.item);
                  }}
                  after={
                    asking === action.item ? (
                      <div className="space-y-2 pb-3">
                        <p className="text-sm text-ink">{action.confirm}</p>
                        <div className="flex gap-1.5">
                          <button type="button" disabled={busy} onClick={() => void run(section, action.item)} className={`${button} border-negative text-negative`}>
                            {busy ? 'Working...' : 'Yes'}
                          </button>
                          <button type="button" disabled={busy} onClick={() => setAsking(null)} className={`${button} border-line text-ink-2`}>
                            Keep
                          </button>
                        </div>
                      </div>
                    ) : null
                  }
                />
              ))}
              {notice && section.id === sectionOf[notice.item] && (
                <li role="status" className={`py-2.5 text-sm ${notice.ok ? 'text-positive' : 'text-negative'}`}>
                  {notice.ok ? 'Done.' : 'That did not work. Nothing may have changed - try again.'}
                </li>
              )}
            </ul>
          </section>
        ))}

      {loaded?.status === 'ready' && <MemoryPanel signedIn={loaded.signedIn} solo={!accounts} />}

      {/* On the account site, nothing is offered until it is known whether anyone is signed in. */}
      {(!accounts || loaded !== null) && (
        <ListCard title="Take it or delete it">
          <li className="border-b border-line pb-2 text-sm text-ink-2 last:border-b-0">
            {takeLines.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </li>
          {signedOut && <PlainRow name="Sign in" href="/auth/login" chevron />}
          {accounts && !signedOut && <ActRow name="Download" href="/api/account/export" />}
          {!signedOut && <PlainRow name={accounts ? 'Delete account' : 'Wipe this device'} href="/account/data" chevron />}
        </ListCard>
      )}
    </div>
  );
}
