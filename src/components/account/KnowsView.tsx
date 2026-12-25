'use client';

import { useCallback, useEffect, useState } from 'react';
import { ActRow } from '@/components/account/ActRow';
import { MemoryPanel } from '@/components/account/MemoryPanel';
import { readMemory, type Memory } from '@/lib/knows/memory';
import { Archive, Bell, Bookmark, Briefcase, ClipboardList, Eye, KeyRound, User, type LucideIcon } from 'lucide-react';
import { Action as KitAction, HeadlineFigure, IconTile, ListCard, Notice, PlainRow, SourceLine, TextAction } from '@/components/ScreenKit';
import { SKELETON } from '@/components/phone/Figure';
import { clearOnDevice, deviceAiSection, deviceSections } from '@/lib/knows/device';
import { heldThings, holdsSomething, type Action, type ClearItem, type Held, type KnowsSection } from '@/lib/knows/sections';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { SettingsLoading } from '@/components/account/SettingsLoading';
import { PageHeader, Sheet } from '@/components/ScreenKitForms';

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

type Card = { label: string; ids: KnowsSection['id'][]; last?: boolean };
/**
 * account-knows-v3.html's cards, top to bottom, in the two columns a laptop puts beside the count. A
 * section not named here joins the last card.
 */
const COLUMNS: Card[][] = [
  [
    { label: 'Setup answers and name', ids: ['setup'] },
    { label: 'Holdings and watchlist', ids: ['book'] },
  ],
  [
    { label: 'Messages and what Lyra noticed', ids: ['messages', 'noticed'] },
    { label: 'Also kept', ids: ['records', 'ai'], last: true },
  ],
];
const CARDED = COLUMNS.flat().flatMap((card) => card.ids);

const PICTURE: Record<KnowsSection['id'], LucideIcon> = {
  setup: ClipboardList,
  book: Briefcase,
  messages: Bell,
  noticed: Eye,
  records: Archive,
  ai: KeyRound,
};

/** Where the foot line's link goes: each item and where it is kept. */
export const KNOWS_WHERE_HREF = '/account/knows/where';

/** What a row says about its section, in a few words: the rest is one tap deeper, in its sheet. */
function summaryOf(section: KnowsSection): string {
  if (section.state === 'unavailable') return 'Data unavailable';
  const value = (label: string) => section.facts.find((fact) => fact.label === label)?.value;
  const none = section.facts.length === 0;
  switch (section.id) {
    case 'setup':
      return holdsSomething(section) ? 'Answered' : 'Not answered yet';
    case 'book': {
      if (none) return 'Nothing yet';
      const held = value('Holdings');
      const watched = value('Names you watch');
      return `${held ?? '0'} ${held === '1' ? 'holding' : 'holdings'}, ${watched ?? '0'} watched`;
    }
    case 'messages': {
      if (!holdsSomething(section)) return 'Not set';
      const quiet = value('Quiet hours');
      return quiet === undefined ? 'Set' : quiet === 'off' ? 'Quiet hours off' : `Quiet ${quiet}`;
    }
    case 'noticed': {
      return holdsSomething(section) ? 'Kept' : 'Nothing yet';
    }
    case 'records': {
      // Never a count: kinds are not records, and a failed read is not a record. A failed read of one kind
      // says "data unavailable" in its fact.
      const failed = section.facts.some((fact) => fact.value === 'data unavailable');
      return holdsSomething(section) ? 'Kept' : failed ? 'Data unavailable' : 'Nothing yet';
    }
    case 'ai': {
      return none ? 'None saved' : 'Saved on this device';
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
  return [pick('Name'), pick('Currency')].filter(Boolean).join(', ') || 'Not set';
}

/** What the Facts row says: how many are kept, or why none are. */
function factsSummary(signedIn: boolean, solo: boolean, memory: Memory | null): string | undefined {
  if (!signedIn) return solo ? 'Needs an account' : 'Sign in to see';
  if (memory === null) return undefined;
  if (memory.status === 'off') return 'Not on yet';
  if (memory.status === 'unavailable') return 'Data unavailable';
  return memory.facts.length === 0 ? 'Nothing yet' : `${memory.facts.length} saved`;
}

/** The words under a row that acts, lined up with its name: past the 36px tile and its gap. */
const UNDER = 'flex flex-wrap gap-x-[16px] pb-[4px] pl-[48px]';

/** A row that says all there is, so it opens nothing: only its one link acts. */
function HeldRow({ name, second, icon, link }: { name: string; second: string; icon: LucideIcon; link: { label: string; href: string } }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <span className="flex min-h-11 items-center gap-3 py-2">
        <IconTile icon={icon} row />
        <span className="min-w-0">
          <span className="block text-[16px] font-semibold leading-6 text-ink">{name}</span>
          <span className="block text-xs text-ink-3 [overflow-wrap:anywhere]">{second}</span>
        </span>
      </span>
      <span className={UNDER}>
        <TextAction label={link.label} href={link.href} />
      </span>
    </li>
  );
}

const OUTLINED = 'shadow-[inset_0_0_0_2px_rgb(var(--lyra-line-strong-rgb))]';

/**
 * How much Lyra holds, first and biggest, over one bar with a block for each thing: filled is in the
 * account, outlined is on this device only. Null holds its place in grey until everything is read.
 */
function HeldCard({ held }: { held: Held | null }) {
  const total = held ? held.account + held.device : 0;
  const things = `${total} ${total === 1 ? 'thing' : 'things'}`;
  return (
    <section aria-label="How much Lyra holds" aria-busy={held === null} className="terminal-panel rounded-panel px-[16px] pb-[12px] pt-[16px]">
      {held === null ? (
        <span aria-hidden className="grid gap-[12px]">
          <span className={`block h-[44px] w-1/2 ${SKELETON}`} />
          <span className={`block h-[8px] w-full ${SKELETON}`} />
          <span className={`block h-[16px] w-3/4 ${SKELETON}`} />
        </span>
      ) : (
        <>
          <HeadlineFigure label="Lyra holds" value={total === 0 ? (held.unsure ? 'Data unavailable' : 'Nothing yet') : held.unsure ? `At least ${things}` : things} />
          <span aria-hidden data-held-bar className="mb-[8px] mt-[12px] flex h-[8px] gap-[2px] overflow-hidden rounded-full">
            {Array.from({ length: Math.max(total, 1) }, (_, place) => (
              <span key={place} className={`block flex-1 ${place < held.account ? 'bg-ink-2' : OUTLINED}`} />
            ))}
          </span>
          {total > 0 ? (
            <p className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-xs text-ink-2">
              <span className="inline-flex min-h-[24px] items-center gap-[6px]">
                <span aria-hidden className="block h-[10px] w-[10px] rounded-full bg-ink-2" />
                In your account <b className="font-semibold text-ink">{held.account}</b>
              </span>{' '}
              <span className="inline-flex min-h-[24px] items-center gap-[6px]">
                <span aria-hidden className={`block h-[10px] w-[10px] rounded-full ${OUTLINED}`} />
                On this device only <b className="font-semibold text-ink">{held.device}</b>
              </span>
            </p>
          ) : null}
        </>
      )}
    </section>
  );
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

  // The facts are read after the rest, so the count waits for them rather than changing under the reader.
  const held =
    loaded?.status !== 'ready' || (loaded.signedIn && memory === null)
      ? null
      : heldThings(loaded.sections, { held: memory?.status === 'ready' && memory.facts.length > 0, unsure: memory?.status === 'unavailable' });
  const nothingYet = held !== null && held.account + held.device === 0 && !held.unsure;
  const setupHref = loaded?.status === 'ready' ? loaded.sections.find((section) => section.id === 'setup')?.links.find((link) => link.label === 'Answer again')?.href : undefined;

  const sectionOf: Record<ClearItem, KnowsSection['id']> = { setup: 'setup', noticed: 'noticed', capture: 'noticed' };

  const cardOf = (card: Card) => {
    if (loaded?.status !== 'ready') return null;
    const sections = loaded.sections.filter((section) => card.ids.includes(section.id) || (card.last && !CARDED.includes(section.id)));
    if (sections.length === 0 && !card.last) return null;
    return (
      <ListCard key={card.label} label={card.label}>
        {sections.map((section) =>
          section.id === 'ai' ? (
            <HeldRow key={section.id} name={section.title} second={summaryOf(section)} icon={PICTURE.ai} link={{ label: 'Change', href: '/account/ai' }} />
          ) : (
            <ActRow
              key={section.id}
              name={section.title}
              second={summaryOf(section)}
              icon={PICTURE[section.id]}
              chevron
              onClick={() => { setNotice(null); setAsking(null); setOpenId(section.id); }}
              after={
                section.links.some((link) => LIST_LINK[link.label]) ? (
                  <div className={UNDER}>
                    {section.links.filter((link) => LIST_LINK[link.label]).map((link) => (
                      <TextAction key={link.href} label={LIST_LINK[link.label]} href={link.href} />
                    ))}
                  </div>
                ) : null
              }
            />
          ),
        )}
        {/* The name and currency the setup answers hold: the account's own when signed in. */}
        {card.ids.includes('setup') && <HeldRow name="Name and currency" second={nameAndCurrency(loaded.sections)} icon={User} link={{ label: 'Edit', href: '/account/profile' }} />}
        {card.last && <ActRow name="Facts you told Lyra" second={factsSummary(loaded.signedIn, !accounts, memory)} icon={Bookmark} chevron onClick={() => setSheet('facts')} />}
      </ListCard>
    );
  };

  // account-knows-v3.html: how much Lyra holds, then each thing. On a laptop the count, the button and
  // the foot line go down the left, and the cards sit in two columns beside them.
  return (
    <div className="mx-auto max-w-xl space-y-[12px] xl:max-w-[1160px]">
      <PageHeader backHref="/account" title="What Lyra knows" />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-[12px] xl:grid-cols-3 xl:grid-rows-[auto_1fr] xl:items-start xl:gap-[16px]">
        <div className="grid gap-[12px] xl:col-start-1 xl:row-start-1">
          {loaded?.status === 'unavailable' ? (
            <>
              <Notice kind="trouble" headline="What Lyra holds could not be read." lines={['Nothing was changed.']} />
              <KitAction quiet wide onClick={() => void load()}>
                Try again
              </KitAction>
            </>
          ) : (
            <HeldCard held={held} />
          )}
          {nothingYet && setupHref ? (
            <KitAction wide href={setupHref}>
              Answer the setup questions
            </KitAction>
          ) : null}
        </div>

        {loaded === null ? (
          <div className="xl:col-span-2 xl:col-start-2 xl:row-span-2 xl:row-start-1">
            <SettingsLoading rows={4} label="Loading what Lyra knows about you" />
          </div>
        ) : null}
        {loaded?.status === 'ready'
          ? COLUMNS.map((cards, at) => (
              <div key={cards[0].label} className={`grid gap-[12px] xl:row-span-2 xl:row-start-1 ${at === 0 ? 'xl:col-start-2' : 'xl:col-start-3'}`}>
                {cards.map(cardOf)}
              </div>
            ))
          : null}

        <div className="grid gap-[12px] xl:col-start-1 xl:row-start-2">
          {/* On the account site, nothing is offered until it is known whether anyone is signed in. Download,
              delete and the wipe are all on Data and privacy; signed out there is no account's copy to take.
              It stays when the count is nothing: this browser can hold what no row here counts, such as a PIN
              or lesson progress, and a new account can still be deleted. */}
          {(!accounts || loaded !== null) &&
            (signedOut ? (
              <KitAction quiet wide href="/auth/login">Sign in</KitAction>
            ) : (
              <KitAction quiet wide href="/account/data">{accounts ? 'Download or delete' : 'Wipe this device'}</KitAction>
            ))}

          {loaded !== null && (
            <SourceLine
              words={signedOut || !accounts ? 'Kept on this device only.' : 'Kept in your account, private to you.'}
              href={KNOWS_WHERE_HREF}
              linkLabel="Where each item lives"
            />
          )}
        </div>
      </div>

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
    </div>
  );
}
