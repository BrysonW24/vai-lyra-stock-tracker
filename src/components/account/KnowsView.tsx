'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { MemoryPanel } from '@/components/account/MemoryPanel';
import { clearOnDevice, deviceAiSection, deviceSections } from '@/lib/knows/device';
import type { Action, ClearItem, KnowsSection } from '@/lib/knows/sections';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { pageTitleClass } from '@/lib/ui';

const panel = 'terminal-panel space-y-2 rounded-panel p-3';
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

  return (
    <div className="space-y-3">
      <header>
        <h1 className={pageTitleClass}>What Lyra knows about you</h1>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">Everything saved that changes what Lyra shows or sends you, and where it is kept.</p>
      </header>

      {loaded === null && <p className="text-sm text-ink-2">Loading...</p>}

      {loaded?.status === 'unavailable' && (
        <section className={panel}>
          <p className="text-sm font-semibold text-ink-title">Your account: data unavailable</p>
          <p className="text-sm text-ink-2">Lyra could not read what your account holds.</p>
          <button type="button" onClick={() => void load()} className={`${button} border-line-strong text-ink-title`}>
            Try again
          </button>
        </section>
      )}

      {loaded?.status === 'ready' &&
        loaded.sections.map((section) => (
          <section key={section.id} className={panel} aria-labelledby={`knows-${section.id}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 id={`knows-${section.id}`} className="text-sm font-semibold text-ink-title">
                {section.title}
              </h2>
              <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-3">
                {section.home === 'account' ? 'Your account' : 'This device only'}
              </span>
            </div>

            {section.state === 'unavailable' ? (
              <p className="text-sm text-negative">Data unavailable.</p>
            ) : section.facts.length === 0 ? (
              <p className="text-sm text-ink-2">{section.empty}</p>
            ) : (
              <dl className="divide-y divide-line">
                {section.facts.map((fact) => (
                  <div key={fact.label} className="flex justify-between gap-3 py-1.5 text-sm">
                    <dt className="text-ink-3">{fact.label}</dt>
                    <dd className="min-w-0 break-words text-right text-ink-title">{fact.value}</dd>
                  </div>
                ))}
              </dl>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {section.links.map((link) => (
                <Link key={link.href} href={link.href} className={`${button} border-line text-ink-2 hover:text-ink-title`}>
                  {link.label}
                </Link>
              ))}
              {section.actions?.map((action: Action) => (
                <button
                  key={action.item}
                  type="button"
                  onClick={() => {
                    setNotice(null);
                    setAsking(action.item);
                  }}
                  className={`${button} border-line text-negative`}
                >
                  {action.label}
                </button>
              ))}
            </div>

            {section.actions
              ?.filter((action) => action.item === asking)
              .map((action) => (
                <div key={action.item} className="space-y-2 rounded-cell border border-line-strong p-2.5">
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
              ))}

            {notice && section.id === sectionOf[notice.item] && (
              <p role="status" className={`text-sm ${notice.ok ? 'text-positive' : 'text-negative'}`}>
                {notice.ok ? 'Done.' : 'That did not work. Nothing may have changed - try again.'}
              </p>
            )}
          </section>
        ))}

      {loaded?.status === 'ready' && <MemoryPanel signedIn={loaded.signedIn} solo={!accounts} />}

      {/* On the account site, nothing is offered until it is known whether anyone is signed in. */}
      {(!accounts || loaded !== null) && (
        <section className={panel}>
          <h2 className="text-sm font-semibold text-ink-title">Take it or delete it</h2>
          <p className="text-sm text-ink-2">
            {signedOut
              ? 'Sign in to download what your account holds, or to delete it.'
              : accounts
              ? 'Download what your account holds, or delete the account from the account page.'
              : 'Everything here lives in this browser. You can wipe it from the settings page.'}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {signedOut && (
              <Link href="/auth/login" className={`${button} border-line text-ink-2`}>
                Sign in
              </Link>
            )}
            {accounts && !signedOut && (
              <a href="/api/account/export" className={`${button} border-line text-ink-2`}>
                Download
              </a>
            )}
            {!signedOut && (
              <Link href="/account/data" className={`${button} border-line text-ink-2`}>
                {accounts ? 'Delete account' : 'Wipe this device'}
              </Link>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
