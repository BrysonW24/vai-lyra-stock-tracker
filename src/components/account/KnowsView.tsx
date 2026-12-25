'use client';

import { useCallback, useEffect, useState } from 'react';
import { ActRow } from '@/components/account/ActRow';
import { MemoryPanel } from '@/components/account/MemoryPanel';
import { readMemory, type Memory } from '@/lib/knows/memory';
import { Action as KitAction, ListCard, Notice, PlainRow, SourceLine, TextAction } from '@/components/ScreenKit';
import { clearOnDevice, deviceAiSection, deviceSections } from '@/lib/knows/device';
import type { Action, ClearItem, KnowsSection } from '@/lib/knows/sections';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { SettingsLoading } from '@/components/account/SettingsLoading';
import { PageHeader, Sheet, SwitchRow } from '@/components/ScreenKitForms';

const button = 'inline-flex min-h-11 items-center justify-center rounded-cell border px-3 text-sm font-semibold disabled:opacity-40';

/** The edit links drawn on the list beside a row, in the words the render uses. */
const LIST_LINK: Record<string, string> = {
  'Answer again': 'Answer',
  'Edit holdings': 'Holdings',
  'Edit watchlist': 'Watchlist',
  'Edit trades': 'Trades',
  'Edit schedule': 'Message times',
  'Edit alerts': 'Alerts',
  'Change or remove': 'Change',
};

/** account-knows.html's cards, top to bottom: which sections share one. A section not named here joins the last. */
const CARDS: { label: string; ids: KnowsSection['id'][] }[] = [
  { label: 'Setup answers and name', ids: ['setup'] },
  { label: 'Holdings and watchlist', ids: ['book'] },
  { label: 'How Lyra messages you', ids: ['messages'] },
  { label: 'Also kept', ids: ['noticed', 'records', 'ai'] },
];
const CARDED = CARDS.flatMap((card) => card.ids);

/** Where the foot line's link goes: each item and where it is kept. */
export const KNOWS_WHERE_HREF = '/account/knows/where';

/** What a row says about its section, in a few words: the rest is one tap deeper, in its sheet. */
function summaryOf(section: KnowsSection): string {
  if (section.state === 'unavailable') return 'Data unavailable';
  const value = (label: string) => section.facts.find((fact) => fact.label === label)?.value;
  const none = section.facts.length === 0;
  switch (section.id) {
    case 'setup':
      return none ? 'Not answered yet' : 'Answered';
    case 'book': {
      if (none) return 'Nothing yet';
      const held = value('Holdings');
      const watched = value('Names you watch');
      return `${held ?? '0'} ${held === '1' ? 'holding' : 'holdings'}, ${watched ?? '0'} watched`;
    }
    case 'messages': {
      if (none) return 'Not set yet';
      const quiet = value('Quiet hours');
      return quiet === undefined ? 'Set' : quiet === 'off' ? 'Quiet hours off' : `Quiet ${quiet}`;
    }
    case 'noticed': {
      // The on/off fact is always there, so it says nothing: something is kept when there is a thing to clear
      // or company sizes are ticked.
      const kept = Boolean(section.actions?.some((action) => action.item === 'noticed')) || Boolean(value('Company sizes you ticked'));
      return kept ? 'Kept' : 'Nothing yet';
    }
    case 'records': {
      // Never a count: kinds are not records, and a failed read is not a record. A failed read of one kind
      // says "data unavailable" in its fact.
      const failed = section.facts.some((fact) => fact.value === 'data unavailable');
      const kept = section.facts.some((fact) => fact.value !== 'data unavailable');
      return kept ? 'Kept' : failed ? 'Data unavailable' : 'Nothing yet';
    }
    case 'ai': {
      // The whole fact fits the row ("Saved for openai, never shown here"), so this row opens nothing.
      const key = value('Your own key');
      return none || !key ? 'None saved' : `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
    }
    default:
      return none ? 'Nothing yet' : 'Kept';
  }
}

export type Loaded = { status: 'ready'; signedIn: boolean; sections: KnowsSection[] } | { status: 'unavailable' } | null;

export async function readSections(accounts: boolean): Promise<Loaded> {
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

/** The words on the Name and currency row, from the setup answers (the account's when signed in). */
function nameAndCurrency(sections: KnowsSection[]): string {
  const setup = sections.find((section) => section.id === 'setup');
  if (!setup || setup.state === 'unavailable') return 'Data unavailable';
  const pick = (label: string) => setup.facts.find((fact) => fact.label === label)?.value;
  return [pick('Name'), pick('Currency')].filter(Boolean).join(', ') || 'Not set yet';
}

/** What the Facts row says: how many are kept, or why none are. */
function factsSummary(signedIn: boolean, solo: boolean, memory: Memory | null): string | undefined {
  if (!signedIn) return solo ? 'Needs an account' : 'Sign in to see';
  if (memory === null) return undefined;
  if (memory.status === 'off') return 'Not on yet';
  if (memory.status === 'unavailable') return 'Data unavailable';
  return memory.facts.length === 0 ? 'None saved' : `${memory.facts.length} saved`;
}

export function KnowsView() {
  const accounts = isSupabaseConfigured();
  const [loaded, setLoaded] = useState<Loaded>(null);
  const [asking, setAsking] = useState<ClearItem | null>(null);
  const [openId, setOpenId] = useState<KnowsSection['id'] | null>(null);
  const [sheet, setSheet] = useState<'facts' | null>(null);
  const [memory, setMemory] = useState<Memory | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ item: ClearItem; ok: boolean } | null>(null);

  const load = useCallback(async () => setLoaded(await readSections(accounts)), [accounts]);

  useEffect(() => {
    void load();
  }, [load]);

  const signedInNow = loaded?.status === 'ready' && loaded.signedIn;
  useEffect(() => {
    if (signedInNow) void readMemory().then(setMemory);
  }, [signedInNow]);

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

  // account-knows.html: four cards of rows, each row's few words under its name and its edit links
  // under it, then one quiet button and the foot line, in the Account hub's centred column.
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <PageHeader backHref="/account" title="What Lyra knows" />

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
        CARDS.map((card, at) => {
          const last = at === CARDS.length - 1;
          const sections = loaded.sections.filter((section) => card.ids.includes(section.id) || (last && !CARDED.includes(section.id)));
          if (sections.length === 0 && !last) return null;
          return (
            <ListCard key={card.label} label={card.label}>
              {sections.map((section) =>
                section.id === 'ai' ? (
                  // Drawn with its link at the end: the row says all there is, so it opens nothing.
                  <SwitchRow key={section.id} name={section.title} second={summaryOf(section)} action={{ label: 'Change', href: '/account/ai' }} />
                ) : (
                  <ActRow
                    key={section.id}
                    name={section.title}
                    second={summaryOf(section)}
                    chevron
                    onClick={() => { setNotice(null); setAsking(null); setOpenId(section.id); }}
                    after={
                      section.links.some((link) => LIST_LINK[link.label]) ? (
                        <div className="flex flex-wrap gap-x-4 pb-1">
                          {section.links.filter((link) => LIST_LINK[link.label]).map((link) => (
                            <TextAction key={link.href} label={LIST_LINK[link.label]} href={link.href} />
                          ))}
                        </div>
                      ) : null
                    }
                  />
                ),
              )}
              {/* The name and currency the setup answers hold: the account's own when signed in. A plain row, not a button. */}
              {card.ids.includes('setup') && <SwitchRow name="Name and currency" second={nameAndCurrency(loaded.sections)} action={{ label: 'Edit', href: '/account/profile' }} />}
              {last && <ActRow name="Facts you told Lyra" second={factsSummary(loaded.signedIn, !accounts, memory)} chevron onClick={() => setSheet('facts')} />}
            </ListCard>
          );
        })}

      {loaded?.status === 'ready' && (() => {
        const section = loaded.sections.find((item) => item.id === openId);
        return (
          <Sheet open={Boolean(section)} title={section?.title ?? ''} onClose={() => { setOpenId(null); setAsking(null); }}>
            {section && (
              <div>
                <p className="text-xs text-ink-3">{section.home === 'account' ? 'Your account' : 'This device only'}</p>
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
                  {/* A link the list does not draw is here, one tap deeper. */}
                  {section.links.filter((link) => !LIST_LINK[link.label] && link.href !== '/account/profile').map((link) => (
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
              </div>
            )}
          </Sheet>
        );
      })()}

      {loaded?.status === 'ready' && (
        <Sheet open={sheet === 'facts'} title="Facts you told Lyra" onClose={() => setSheet(null)}>
          <MemoryPanel signedIn={loaded.signedIn} solo={!accounts} bare onLoaded={setMemory} />
        </Sheet>
      )}

      {/* On the account site, nothing is offered until it is known whether anyone is signed in. Download,
          delete and the wipe are all on Data and privacy; signed out there is no account's copy to take. */}
      {(!accounts || loaded !== null) &&
        (signedOut ? (
          <KitAction quiet wide href="/auth/login">Sign in</KitAction>
        ) : (
          <KitAction quiet wide href="/account/data">{accounts ? 'Download or delete' : 'Wipe this device'}</KitAction>
        ))}

      {loaded?.status === 'ready' && (
        <SourceLine
          words={signedOut || !accounts ? 'Kept on this device only.' : 'Kept in your account, private to you.'}
          href={KNOWS_WHERE_HREF}
          linkLabel="Where each item lives"
        />
      )}
    </div>
  );
}
