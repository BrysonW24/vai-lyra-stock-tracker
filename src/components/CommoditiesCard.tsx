'use client';

import { useState } from 'react';
import { Gem } from 'lucide-react';
import { Chips } from '@/components/ScreenKitForms';
import { Action, HeadlineFigure, IconTile, Notice, SourceLine } from '@/components/ScreenKit';
import { RowOpener } from '@/components/ScreenKitOpen';
import { DataMark } from '@/components/phone/DataLabel';
import { COMMODITIES } from '@/lib/commodities';

/**
 * Commodities as explore-commodities.html draws it: what is tracked, chips to narrow the list, and one
 * row a material that opens in place to its note. Lyra has no commodity prices yet, so the render's
 * invented prices are left out: the page carries "Sample commentary. No prices yet." and no figures.
 */

const groups = ['All', 'AI build-out', 'Metals', 'Energy'] as const;
const energy = new Set(['Crude oil', 'Natural gas', 'Uranium']);
const linked = COMMODITIES.filter((material) => material.ai).length;
/** The render shows five rows, then "Show all". */
const FIRST = 5;

export function CommoditiesCard() {
  const [group, setGroup] = useState<(typeof groups)[number]>('All');
  const [all, setAll] = useState(false);
  const materials = COMMODITIES.filter((item) => {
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
        value={group}
        onChange={setGroup}
        options={groups.map((value) => ({ value, label: value === 'All' ? `All ${COMMODITIES.length}` : value }))}
      />
      <ul aria-label="Materials" className="terminal-panel rounded-panel px-4">
        {shown.map((c) => (
          <li key={c.name} className="relative border-b border-line py-[8px] last:border-b-0">
            <span className="flex min-h-11 items-center gap-[12px]">
              {/* Research's tile colour, as on the Explore menu: a tile's colour is its group. */}
              <IconTile icon={Gem} group="research" row />
              <span className="flex min-w-0 flex-1 flex-wrap max-md:flex-wrap">
                <span className="basis-full text-body font-semibold text-ink">{c.name}</span>
                <span className="basis-full text-xs text-ink-3 max-md:basis-full max-md:text-xs md:truncate">{c.from}</span>
              </span>
            </span>
            <RowOpener label={`${c.name} details`}>
              <span className="flex items-start gap-[8px]">
                <DataMark kind="sample" />
                <span className="min-w-0">{c.note}</span>
              </span>
              {c.ai ? <span className="text-ink-2">Tied to the AI build-out.</span> : null}
            </RowOpener>
          </li>
        ))}
      </ul>
      {materials.length > FIRST && !all ? (
        <Action quiet wide onClick={() => setAll(true)}>
          {`Show all ${materials.length}`}
        </Action>
      ) : null}
      <SourceLine words="Source countries are reference data" />
    </section>
  );
}
