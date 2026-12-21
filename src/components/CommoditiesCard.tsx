'use client';

import { useState } from 'react';
import { Flame, Gem, Zap } from 'lucide-react';
import { Chips, Sheet } from '@/components/ScreenKitForms';
import { Action, HeadlineFigure, IconTile, Notice, SourceLine } from '@/components/ScreenKit';
import { DataMark } from '@/components/phone/DataLabel';
import { COMMODITIES } from '@/lib/commodities';

/**
 * Commodities as explore-commodities.html draws it: what is tracked, chips to narrow the list, and one
 * row a material that opens to its note. Lyra has no commodity prices yet, so the render's
 * invented prices are left out: the page carries "Sample commentary. No prices yet." and no figures.
 */

const groups = ['All', 'AI build-out', 'Metals', 'Energy'] as const;
const energy = new Set(['Crude oil', 'Natural gas', 'Uranium']);
const linked = COMMODITIES.filter((material) => material.ai).length;
/** The render's five lead the list; the rest keep the catalogue's order. */
const LEADS = ['Copper', 'Gold', 'Uranium', 'Natural gas', 'Lithium'];
const place = (name: string) => (LEADS.includes(name) ? LEADS.indexOf(name) : LEADS.length);
const LISTED = [...COMMODITIES].sort((a, b) => place(a.name) - place(b.name));
/** One drawing a kind, as the render: a bolt for uranium, a flame for oil and gas, a stone for the rest. */
const iconOf = (name: string) => (name === 'Uranium' ? Zap : energy.has(name) ? Flame : Gem);
/** The render shows five rows, then "Show all". */
const FIRST = 5;

export function CommoditiesCard() {
  const [group, setGroup] = useState<(typeof groups)[number]>('All');
  const [all, setAll] = useState(false);
  const [opened, setOpened] = useState<(typeof COMMODITIES)[number] | null>(null);
  const materials = LISTED.filter((item) => {
    if (group === 'All') return true;
    if (group === 'AI build-out') return item.ai;
    return group === 'Energy' ? energy.has(item.name) : !energy.has(item.name);
  });
  const shown = all ? materials : materials.slice(0, FIRST);
  return (
    <section className="space-y-[12px]">
      <Notice kind="caution" headline="Sample commentary." lines={['No prices yet.']} />
      <div className="terminal-panel rounded-panel p-[16px]">
        <HeadlineFigure label="Tracked" value={String(COMMODITIES.length)} note={`${linked} tied to the AI build-out`} />
      </div>
      <Chips
        label="Materials"
        oneRow
        value={group}
        onChange={setGroup}
        options={groups.map((value) => ({ value, label: value === 'All' ? `All ${COMMODITIES.length}` : value }))}
      />
      <ul aria-label="Materials" className="terminal-panel rounded-panel px-4">
        {shown.map((c) => (
          <li key={c.name} className="border-b border-line last:border-b-0">
            <button type="button" aria-haspopup="dialog" aria-label={`${c.name} details`} onClick={() => setOpened(c)} className="flex min-h-[52px] w-full items-center gap-[12px] py-[8px] text-left">
              {/* Research's tile colour, as on the Explore menu: a tile's colour is its group. */}
              <IconTile icon={iconOf(c.name)} group="research" row />
              <span className="flex min-w-0 flex-1 flex-wrap max-md:flex-wrap">
                <span className="basis-full text-body font-semibold text-ink">{c.name}</span>
                <span className="basis-full text-xs text-ink-3 max-md:basis-full max-md:text-xs md:truncate">{c.from}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {materials.length > FIRST && !all ? (
        <Action quiet wide onClick={() => setAll(true)}>
          {`Show all ${materials.length}`}
        </Action>
      ) : null}
      <SourceLine words="Source countries are reference data" />

      <Sheet open={opened !== null} title={opened?.name ?? ''} onClose={() => setOpened(null)}>
        {opened ? (
          <div className="space-y-[12px]">
            <p className="text-sub text-ink-3">{opened.from}</p>
            <Notice kind="caution" headline="Sample commentary." lines={['No prices yet.']} />
            <p className="flex items-start gap-[8px] text-body text-ink">
              <DataMark kind="sample" />
              <span className="min-w-0">{opened.note}</span>
            </p>
            {opened.ai ? <p className="text-sub text-ink-2">Tied to the AI build-out.</p> : null}
          </div>
        ) : null}
      </Sheet>
    </section>
  );
}
