'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Chips } from '@/components/ScreenKitForms';
import { HeadlineFigure, Tag } from '@/components/ScreenKit';
import { SampleNote } from '@/components/SampleNote';
import { COMMODITIES } from '@/lib/commodities';

const groups = ['All', 'AI build-out', 'Metals', 'Energy'] as const;
const energy = new Set(['Crude oil', 'Natural gas', 'Uranium']);
const linked = COMMODITIES.filter((material) => material.ai).length;

export function CommoditiesCard() {
  const [group, setGroup] = useState<(typeof groups)[number]>('All');
  const materials = COMMODITIES.filter((item) => {
    if (group === 'All') return true;
    if (group === 'AI build-out') return item.ai;
    return group === 'Energy' ? energy.has(item.name) : !energy.has(item.name);
  });
  return (
    <section className="space-y-3">
      <SampleNote label="Illustrative commentary">Live commodity prices are unavailable.</SampleNote>
      <HeadlineFigure label="Tracked" value={String(COMMODITIES.length)} note={`${linked} tied to the AI build-out`} />
      <Chips label="Materials" value={group} onChange={setGroup}
        options={groups.map((value) => ({ value, label: value === 'All' ? `All ${COMMODITIES.length}` : value }))} />
      <ul className="terminal-panel divide-y divide-line rounded-panel px-4">
        {materials.map((c) => (
          <li key={c.name}>
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-3 [&::-webkit-details-marker]:hidden">
                <span className="flex min-w-0 flex-1 items-center gap-x-2 gap-y-0.5 max-md:flex-wrap">
                  <span className="text-body font-semibold text-ink">{c.name}</span>
                  {c.ai && <Tag>AI</Tag>}
                  <span className="text-xs text-ink-3 max-md:basis-full max-md:text-xs md:ml-auto md:truncate">{c.from}</span>
                </span>
                <ChevronDown size={16} aria-hidden className="shrink-0 text-ink-3 group-open:rotate-180" />
              </summary>
              <p className="pb-3 text-sub leading-relaxed text-ink-2">{c.note}</p>
            </details>
          </li>
        ))}
      </ul>
      <p className="text-xs text-ink-3">Source countries are reference data and notes are illustrative.</p>
    </section>
  );
}
