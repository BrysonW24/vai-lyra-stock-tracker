'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Minus, Plus, RefreshCw, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { CardErrorBoundary } from '@/components/CardErrorBoundary';
import { DetailDrawer } from '@/components/DetailDrawer';
import {
  HOME_WIDGETS,
  HOME_WIDGET_GROUPS,
  addWidget,
  clearCommandLayout,
  defaultLayout,
  isAustralianReader,
  loadCommandLayout,
  moveShown,
  removeWidget,
  saveCommandLayout,
  widgetLabel,
  type CommandLayoutState,
} from '@/lib/command-layout';

export interface CommandSectionNode {
  id: string;
  node: ReactNode;
}

interface CommandLayoutProps {
  sections: CommandSectionNode[];
  /** Rendered on the left of the top row (e.g. the local context bar). */
  leading?: ReactNode;
}

const ICON_BUTTON =
  'grid h-11 w-11 shrink-0 place-items-center rounded-cell border border-line-strong bg-panel text-ink-2 transition enabled:hover:text-ink disabled:opacity-30';

/**
 * Home's widget frame. The server page builds every widget; this draws the ones that are on, in
 * the reader's order, and opens Customise to add, remove and reorder them. The choices are saved
 * on this device. The first paint is the plain default (the same on the server); the reader's own
 * choices, and the Australia tape for a reader in Australia, apply after mount.
 */
export function CommandLayout({ sections, leading }: CommandLayoutProps) {
  const knownIds = useMemo(() => sections.map((s) => s.id), [sections]);
  const byId = useMemo(() => new Map(sections.map((s) => [s.id, s.node])), [sections]);
  const knownKey = knownIds.join(',');

  const [state, setState] = useState<CommandLayoutState>(() => defaultLayout(knownIds));
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);

  // Manual hard refresh: re-run the server components (re-fetch the latest scan / prices) without a
  // full page reload. The spinner is a brief visual; data swaps in when the refetch resolves.
  const refresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    router.refresh();
    window.setTimeout(() => setRefreshing(false), 900);
  };

  useEffect(() => {
    setState(loadCommandLayout(knownIds, isAustralianReader()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [knownKey]);

  const persist = (next: CommandLayoutState) => {
    setState(next);
    saveCommandLayout(next);
  };
  const reset = () => {
    clearCommandLayout();
    setState(defaultLayout(knownIds, isAustralianReader()));
  };

  const hiddenSet = new Set(state.hidden);
  const shown = state.order.filter((id) => !hiddenSet.has(id) && byId.has(id));
  const off = knownIds.filter((id) => hiddenSet.has(id));

  return (
    <>
      {/* The page's one main heading (audit V4-154). Read out, not drawn: the bar already says Home. */}
      <h1 className="sr-only">Home</h1>
      {/* On a phone the date line takes its own row, so the two buttons never cut it short. */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">{leading}</div>
        <button
          type="button"
          onClick={refresh}
          disabled={refreshing}
          aria-label="Refresh data"
          title="Refresh - re-pull the latest scan"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-cell border border-line-strong bg-panel text-ink-3 transition hover:border-line-hair hover:text-ink disabled:opacity-60"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
        </button>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-cell border border-line-strong bg-panel px-3 text-sm font-semibold text-ink transition hover:border-line-hair"
        >
          <SlidersHorizontal size={14} aria-hidden /> Customise
        </button>
      </div>

      {/* One column on a phone. Two from 1100px, where a tape or a wide board takes both. */}
      <div data-home-widgets className="grid grid-cols-1 gap-3 min-[1100px]:grid-cols-2 min-[1100px]:items-start">
        {shown.map((id) => (
          <div
            key={id}
            data-widget={id}
            className={`min-w-0 empty:hidden ${HOME_WIDGETS[id] && !HOME_WIDGETS[id].wide ? '' : 'min-[1100px]:col-span-2'}`}
          >
            {/* One widget that fails to draw never takes the rest of Home with it. */}
            <CardErrorBoundary>{byId.get(id)}</CardErrorBoundary>
          </div>
        ))}
      </div>

      <DetailDrawer open={open} onClose={() => setOpen(false)} title="Customise Home" subtitle="Saved on this device.">
        <section aria-labelledby="home-widgets-on">
          <h2 id="home-widgets-on" className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">On Home</h2>
          <ul className="mt-1 divide-y divide-line">
            {shown.map((id, i) => (
              <li key={id} data-on-widget={id} className="flex min-h-12 items-center gap-2 py-1">
                <span className="min-w-0 flex-1 text-[15px] text-ink-title">{widgetLabel(id)}</span>
                <button type="button" onClick={() => persist(moveShown(state, id, -1))} disabled={i === 0} aria-label={`Move ${widgetLabel(id)} up`} className={ICON_BUTTON}>
                  <ArrowUp size={16} aria-hidden />
                </button>
                <button type="button" onClick={() => persist(moveShown(state, id, 1))} disabled={i === shown.length - 1} aria-label={`Move ${widgetLabel(id)} down`} className={ICON_BUTTON}>
                  <ArrowDown size={16} aria-hidden />
                </button>
                <button type="button" onClick={() => persist(removeWidget(state, id))} aria-label={`Remove ${widgetLabel(id)}`} className={`${ICON_BUTTON} border-negative/40 text-negative enabled:hover:text-negative`}>
                  <Minus size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          {shown.length === 0 && <p className="py-2 text-sm text-ink-2">Nothing is on Home. Add a widget below.</p>}
        </section>

        {off.length > 0 && (
          <section aria-labelledby="home-widgets-add">
            <h2 id="home-widgets-add" className="text-[15px] font-semibold text-ink-title">Add a widget</h2>
            {HOME_WIDGET_GROUPS.map((group) => {
              const ids = off.filter((id) => (HOME_WIDGETS[id]?.group ?? 'setups') === group.id);
              if (ids.length === 0) return null;
              return (
                <div key={group.id} data-widget-group={group.id}>
                  <h3 className="mt-3 text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">{group.title}</h3>
                  <ul className="mt-1 divide-y divide-line">
                    {ids.map((id) => (
                      <li key={id} data-off-widget={id} className="flex min-h-12 items-center gap-2 py-1">
                        <span className="min-w-0 flex-1 text-[15px] text-ink-title">
                          {widgetLabel(id)}
                          {HOME_WIDGETS[id]?.hint && <span className="ml-1.5 text-xs text-ink-3">{HOME_WIDGETS[id].hint}</span>}
                        </span>
                        <button type="button" onClick={() => persist(addWidget(state, id))} aria-label={`Add ${widgetLabel(id)}`} className={`${ICON_BUTTON} border-positive/40 text-positive enabled:hover:text-positive`}>
                          <Plus size={16} aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </section>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-cell border border-accent-border bg-accent-tint px-3 text-sm font-semibold text-accent transition hover:brightness-95"
          >
            Done
          </button>
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-cell border border-line-strong bg-panel px-3 text-sm font-semibold text-ink-2 transition hover:text-ink"
          >
            <RotateCcw size={14} aria-hidden /> Reset
          </button>
        </div>
      </DetailDrawer>
    </>
  );
}
