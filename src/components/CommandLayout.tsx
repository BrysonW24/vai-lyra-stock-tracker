'use client';

import { ChannelLogo } from '@/components/notifications/ChannelLogo';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Minus, Plus, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { CardErrorBoundary } from '@/components/CardErrorBoundary';
import { HomeGradientProvider } from '@/components/GradientTaken';
import { HomeCardsProvider, type HomeCards } from '@/components/HomeCard';
import { PretendTradeHost } from '@/components/practice/PretendTradeHost';
import { gradientTaken, type GradientHolder } from '@/lib/home-gradient';
import { HOME_WIDE_QUERY } from '@/lib/home-width';
import { Sheet } from '@/components/ScreenKitForms';
import { Action, EmptyState, ICON, IconTile, Notice } from '@/components/ScreenKit';
import { HOME_WIDGET_TILES } from '@/components/home-widget-tiles';
import {
  HOME_WIDGETS,
  HOME_WIDGET_GROUPS,
  addWidget,
  clearCommandLayout,
  defaultLayout,
  heldFromFirstRow,
  inListOrder,
  isAustralianReader,
  loadCommandLayout,
  moveShown,
  removeWidget,
  saveCommandLayout,
  stacksThenRest,
  widgetLabel,
  type CommandLayoutState,
} from '@/lib/command-layout';

export interface CommandSectionNode {
  id: string;
  node: ReactNode;
}

function Tile({ id }: { id: string }) {
  if (id === 'telegram') return <ChannelLogo channel="telegram" />;
  const [icon, group] = HOME_WIDGET_TILES[id] ?? [Plus, 'desk'];
  return <IconTile icon={icon} group={group} />;
}

const NONE_ALSO_ON: readonly string[] = [];

interface CommandLayoutProps {
  sections: CommandSectionNode[];
  /** Rendered on the left of the top row (e.g. the local context bar). */
  leading?: ReactNode;
  afterHeader?: ReactNode;
  /** Drawn under Your book (the setup row). With the book off Home it keeps its place under the header. */
  afterBook?: ReactNode;
  /**
   * A widget a link asked for ("/?goal=1" asks for the goal panel). Drawn first when the reader's
   * layout has it off, for this visit only: their layout is never changed or saved by it. When the reader adds it
   * from the card itself, it stays where they pressed until they leave, and takes its own place on the next visit.
   */
  asked?: AskedWidget;
  /**
   * The part of Home that holds its one gradient button (`src/lib/home-gradient.ts`). While it is
   * on screen, a widget that offers its own ("Ask Lyra", the goal editor) draws it quiet.
   */
  gradientHolder?: GradientHolder;
  /**
   * The screen was laptop width when this device last drew Lyra (home-width.ts), so the first paint is the two
   * columns and no card is rebuilt once the app starts. Only a start: the real width is still checked here.
   */
  startWide?: boolean;
  /**
   * Cards that are on by default for this reader: the goal card, for a reader with a goal (founder, 24 Dec 2026).
   * A default only. A reader who has saved their own Home keeps it as they saved it.
   */
  alsoOn?: readonly string[];
}

/** A widget a link asked for, and what Home says when that widget has nothing to draw. */
export interface AskedWidget {
  id: string;
  missing: string;
}

// Home revision 3 groups Lyra's cards into two stacks on a laptop (homeStacks). From the first card the reader
// has moved or added, their own order takes precedence, so a move in Customise has the same effect at every width.

// Remove and add carry the box, so they read as the action; up and down are quiet (home-customise.html).
const ICON_BUTTON =
  'grid h-11 w-11 shrink-0 place-items-center rounded-control border border-line-strong bg-panel text-ink-2 transition enabled:hover:text-ink disabled:opacity-30';
const QUIET_ICON_BUTTON =
  'grid h-11 w-11 shrink-0 place-items-center rounded-control text-ink-2 transition enabled:hover:bg-panel enabled:hover:text-ink disabled:opacity-30';

/**
 * Home's widget frame. The server page builds every widget; this draws the ones that are on, in
 * the reader's order, and opens Customise to add, remove and reorder them. The choices are saved
 * on this device. The first paint is the plain default (the same on the server), in two columns where `startWide` says so; the reader's own
 * choices, and the Australia tape for a reader in Australia, apply after mount.
 */
export function CommandLayout({ sections, leading, afterHeader, afterBook, asked, gradientHolder, startWide = false, alsoOn = NONE_ALSO_ON }: CommandLayoutProps) {
  const knownIds = useMemo(() => sections.map((s) => s.id), [sections]);
  const byId = useMemo(() => new Map(sections.map((s) => [s.id, s.node])), [sections]);
  const knownKey = knownIds.join(',');

  const alsoOnKey = alsoOn.join(',');
  const [state, setState] = useState<CommandLayoutState>(() => defaultLayout(knownIds, false, alsoOn));
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  const [laptop, setLaptop] = useState(startWide);
  useEffect(() => {
    const screen = window.matchMedia?.(HOME_WIDE_QUERY);
    if (!screen) return;
    const sync = () => setLaptop(screen.matches);
    sync();
    screen.addEventListener?.('change', sync);
    return () => screen.removeEventListener?.('change', sync);
  }, []);

  // Manual hard refresh: re-run the server components (re-fetch the latest scan / prices) without a
  // full page reload. The spinner is a brief visual; data swaps in when the refetch resolves.
  const refresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    router.refresh();
    window.setTimeout(() => setRefreshing(false), 900);
  };

  useEffect(() => {
    setState(loadCommandLayout(knownIds, isAustralianReader(), alsoOn));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [knownKey, alsoOnKey]);

  const persist = (next: CommandLayoutState) => {
    setState(next);
    saveCommandLayout(next);
  };

  // A button that is pressed can move (a row going up) or leave (a row removed or added). Without
  // this, focus falls to the page and a keyboard reader starts again from the top of the sheet.
  const [focusAfter, setFocusAfter] = useState<string | null>(null);
  useEffect(() => {
    if (!focusAfter) return;
    const selector = focusAfter === 'done' ? '[data-customise-actions] > :last-child' : `[data-customise="${focusAfter}"]`;
    document.querySelector<HTMLElement>(`[role="dialog"] ${selector}`)?.focus();
    setFocusAfter(null);
  }, [focusAfter, state]);
  const reset = () => {
    clearCommandLayout();
    setState(defaultLayout(knownIds, isAustralianReader(), alsoOn));
  };

  const hiddenSet = new Set(state.hidden);
  const shown = state.order.filter((id) => !hiddenSet.has(id) && byId.has(id));
  const off = inListOrder(knownIds.filter((id) => hiddenSet.has(id)));
  const offByGroup = HOME_WIDGET_GROUPS.map((group) => ({ group, ids: off.filter((id) => (HOME_WIDGETS[id]?.group ?? 'setups') === group.id) }));
  // The add list as the sheet draws it, group by group.
  const offInOrder = offByGroup.flatMap(({ ids }) => ids);

  const move = (id: string, by: -1 | 1) => {
    const at = shown.indexOf(id) + by;
    persist(moveShown(state, id, by));
    // Stay on the same button, or on the other one when this row reached the end it was moving to.
    const end = by < 0 ? at === 0 : at === shown.length - 1;
    setFocusAfter(`${(by < 0) !== end ? 'up' : 'down'}:${id}`);
  };
  const remove = (id: string) => {
    const at = shown.indexOf(id);
    persist(removeWidget(state, id));
    const next = shown[at + 1] ?? shown[at - 1];
    // The next row's remove, or this widget's add when it was the last one on Home.
    setFocusAfter(next ? `remove:${next}` : `add:${id}`);
  };
  const add = (id: string) => {
    const at = offInOrder.indexOf(id);
    persist(addWidget(state, id));
    const next = offInOrder[at + 1] ?? offInOrder[at - 1];
    setFocusAfter(next ? `add:${next}` : 'done');
  };
  const [addedInPlace, setAddedInPlace] = useState<string | null>(null);
  const cards: HomeCards = {
    isOn: (id) => shown.includes(id),
    show: (id) => {
      if (!byId.has(id) || shown.includes(id)) return;
      setAddedInPlace(id);
      persist(addWidget(state, id));
    },
  };
  const askedHere = asked && byId.get(asked.id) && (!shown.includes(asked.id) || addedInPlace === asked.id) ? asked.id : null;
  // Drawn once: a card held at the top is not drawn again in its own place.
  const inPlace = shown.filter((id) => id !== askedHere);
  // Asked for but unable to draw (its read failed): say so, never show nothing where the link pointed.
  const askedMissing = asked && byId.has(asked.id) && !byId.get(asked.id) ? asked.missing : null;
  const wide = laptop ? stacksThenRest(inPlace, knownIds) : null;
  // Before the app starts, this one has a row of its own on a laptop, never half of Your portfolio's.
  const ownRow = laptop ? null : heldFromFirstRow(inPlace);
  const cell = (id: string) => inPlace.includes(id) ? (
    <div
      key={id}
      data-widget={id}
      // A card still being sent holds only a <template>, which is not empty and would keep a place, and its gap, for nothing.
      className={`min-w-0 empty:hidden [&:not(:has(>:not(template)))]:hidden min-[1100px]:grow ${HOME_WIDGETS[id] && !HOME_WIDGETS[id].wide && id !== ownRow ? 'min-[1100px]:basis-[40%]' : 'min-[1100px]:col-span-2 min-[1100px]:basis-full'}`}
    >
      {/* One widget that fails to draw never takes the rest of Home with it. */}
      <CardErrorBoundary>{byId.get(id)}</CardErrorBoundary>
      {/* The gap belongs to the row, so a row that is put away leaves none behind. */}
      {id === 'book' && afterBook ? <div data-after-book className="empty:hidden [&>*]:mt-[12px]">{afterBook}</div> : null}
    </div>
  ) : null;

  return (
    <HomeGradientProvider taken={gradientTaken(gradientHolder, shown)}>
    <HomeCardsProvider value={cards}>
    <PretendTradeHost>
      {/* The wider gap is for 375 and up. Safari's engine leaves a scroll bar out of that width, so it is asked for from 366:
          else the gap would change, and Refresh move, as a panel hides the bar. */}
      <div className="flex items-center justify-end gap-2 min-[366px]:gap-3">
        {/* Keep the page heading inside the row so it doesn't add an extra stack gap. */}
        <h1 className="sr-only">Home</h1>
        <div className="min-w-0 flex-1">{leading}</div>
        <button
          type="button"
          onClick={refresh}
          disabled={refreshing}
          aria-label="Refresh data"
          title="Refresh - re-pull the latest scan"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-control border border-line-strong bg-panel text-ink-3 transition hover:border-line-hair hover:text-ink disabled:opacity-60"
        >
          <RefreshCw size={ICON.small} strokeWidth={ICON.stroke} className={refreshing ? 'animate-spin' : ''} />
        </button>
        <Action quiet className="shrink-0" onClick={() => setOpen(true)}>
          <SlidersHorizontal size={ICON.small} strokeWidth={ICON.stroke} aria-hidden /> Customise
        </Action>
      </div>
      {afterHeader}
      {shown.includes('book') ? null : afterBook}

      {askedMissing ? (
        <div data-asked-missing className="min-w-0">
          <Notice kind="trouble" headline={askedMissing} lines={['Nothing has been lost or changed.']} />
        </div>
      ) : null}
      {askedHere ? (
        <div data-widget={askedHere} data-asked className="min-w-0">
          <CardErrorBoundary>{byId.get(askedHere)}</CardErrorBoundary>
        </div>
      ) : null}

      {/* One column on a phone. Two from 1100px, where a tape or a wide board takes both. home.html's gaps, in px because the root font is 15px: 12 between cards and down a stack, 16 both ways on a laptop.
          Everything outside the stacks is in rows that wrap: two cards share a row, and one with no partner (the next is wide, or draws nothing) takes the whole row, never leaving half of it blank.
          The cards settle after the first paint, and the foot of the page would ride up and down the screen with them. So they
          are never shorter than the screen under the header (the row above and its gaps are 132px or more), and the foot
          starts below it. In vh, which stays put as a phone's toolbar slides away. With nothing on Home there is nothing to settle. */}
      <div data-home-widgets data-home-wide={wide ? true : undefined} className={`grid grid-cols-1 content-start gap-[12px] min-[1100px]:grid-cols-2 min-[1100px]:items-start min-[1100px]:gap-[16px] min-[1100px]:flex min-[1100px]:flex-wrap ${inPlace.length ? 'min-h-[calc(100vh-132px)]' : ''}`}>
        {wide ? (
          <>
            {wide.stacks.lead.length ? (
              // Side by side, and one alone takes the row: Next for you draws nothing until there is something to say.
              <div data-home-lead className="flex min-w-0 basis-full flex-col gap-[12px] min-[1100px]:col-span-2 min-[1100px]:flex-row min-[1100px]:items-start min-[1100px]:gap-[16px] min-[1100px]:[&>*]:flex-1 min-[1100px]:[&>*]:basis-0">
                {wide.stacks.lead.map(cell)}
              </div>
            ) : null}
            {wide.stacks.top.map(cell)}
            {wide.pairs.map((pair) => (
              // One whose partner is off, or draws nothing, takes the row. A pair that draws nothing at all goes, with its gap.
              <div key={pair.join()} data-home-pair className="flex min-w-0 basis-full items-start gap-[16px] [&:not(:has(>:not(:empty)))]:hidden [&>*]:flex-1 [&>*]:basis-0">
                {pair.map(cell)}
              </div>
            ))}
            {wide.pairs.length ? null : (['left', 'right'] as const).map((side) => (
              // A stack whose cards all draw nothing goes, and the other takes the row.
              <div key={side} data-home-stack={side} className="grid min-w-0 grow basis-[40%] gap-[12px] [&:not(:has(>:not(:empty)))]:hidden">
                {wide.stacks[side].map(cell)}
              </div>
            ))}
            {wide.stacks.bottom.map(cell)}
            {wide.rest.map(cell)}
          </>
        ) : inPlace.map(cell)}
      </div>
      {/* Everything removed: say so, and one tap opens the sheet to add a widget back (home-customise.html). */}
      {shown.length === 0 && !askedHere ? (
        <div data-home-empty className="terminal-panel rounded-card">
          <EmptyState
            icon={SlidersHorizontal}
            group="learn"
            line="Nothing is on Home."
            action={
              <Action onClick={() => setOpen(true)}>
                <Plus size={ICON.small} strokeWidth={ICON.stroke} aria-hidden /> Add a widget
              </Action>
            }
          />
        </div>
      ) : null}

      {/* The kit sheet: from the bottom on a phone; from 768px a panel on the right, Home in view beside it. */}
      <Sheet open={open} onClose={close} title="Customise Home" wide="side">
        <div className="space-y-4">
          <p className="-mt-2 text-xs text-ink-3">Saved on this device</p>
          <section aria-labelledby="home-widgets-on">
            <h2 id="home-widgets-on" className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">On Home</h2>
            <ul className="mt-1 divide-y divide-line">
              {shown.map((id, i) => (
                <li key={id} data-on-widget={id} className="flex min-h-[52px] items-center gap-2 py-1">
                  <Tile id={id} />
                  <span className="min-w-0 flex-1 text-base font-semibold text-ink">{widgetLabel(id)}</span>
                  <button type="button" data-customise={`up:${id}`} onClick={() => move(id, -1)} disabled={i === 0} aria-label={`Move ${widgetLabel(id)} up`} className={QUIET_ICON_BUTTON}>
                    <ArrowUp size={16} aria-hidden />
                  </button>
                  <button type="button" data-customise={`down:${id}`} onClick={() => move(id, 1)} disabled={i === shown.length - 1} aria-label={`Move ${widgetLabel(id)} down`} className={QUIET_ICON_BUTTON}>
                    <ArrowDown size={16} aria-hidden />
                  </button>
                  <button type="button" data-customise={`remove:${id}`} onClick={() => remove(id)} aria-label={`Remove ${widgetLabel(id)}`} className={ICON_BUTTON}>
                    <Minus size={16} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            {shown.length === 0 && <p className="py-2 text-sm text-ink-2">Nothing is on Home.</p>}
          </section>

          <section aria-labelledby="home-widgets-add">
            <h2 id="home-widgets-add" className="text-base font-semibold text-ink">Add a widget</h2>
            {off.length === 0 && <p className="py-2 text-sm text-ink-2">Everything is on Home.</p>}
            {offByGroup.map(({ group, ids }) => {
              if (ids.length === 0) return null;
              return (
                <div key={group.id} data-widget-group={group.id}>
                  <h3 className="mt-3 text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">{group.title}</h3>
                  <ul className="mt-1 divide-y divide-line">
                    {ids.map((id) => (
                      <li key={id} data-off-widget={id} className="flex min-h-[52px] items-center gap-2 py-1">
                        <Tile id={id} />
                        <span className="min-w-0 flex-1 text-base font-semibold text-ink">
                          {widgetLabel(id)}
                          {HOME_WIDGETS[id]?.hint && <span className="block text-xs font-normal text-ink-3">{HOME_WIDGETS[id].hint}</span>}
                        </span>
                        <button type="button" data-customise={`add:${id}`} onClick={() => add(id)} aria-label={`Add ${widgetLabel(id)}`} className={ICON_BUTTON}>
                          <Plus size={16} aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </section>

          <div data-customise-actions className="grid grid-cols-2 gap-2">
            <Action quiet onClick={reset}>Reset to Lyra&apos;s order</Action>
            <Action onClick={close}>Done</Action>
          </div>
        </div>
      </Sheet>
    </PretendTradeHost>
    </HomeCardsProvider>
    </HomeGradientProvider>
  );
}
