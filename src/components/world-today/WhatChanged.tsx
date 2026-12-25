import type { ReactNode } from 'react';
import { PieChart } from 'lucide-react';
import { Action, EmptyState, GroupLabel, Notice } from '@/components/ScreenKit';
import { MoveBars } from '@/components/ScreenKitCharts';
import { TrendTiles } from '@/components/world-today/TrendTiles';
import type { Move, World } from '@/lib/world-today/world';
import { recordNotice } from '@/lib/world-today/words';

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="terminal-panel rounded-card pb-[12px]">
      <h2 className="px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">{title}</h2>
      {note ? <p className="px-[16px] pb-[8px] text-small text-ink-3">{note}</p> : null}
      <div className="grid gap-[12px] px-[16px]">{children}</div>
    </section>
  );
}

const bars = (moves: readonly Move[]) => moves.map(({ short, value, text }) => ({ name: short, value, text }));

/** What turned in the day's run, as daily-charts/index.html draws it: its own page on a phone, beside the wall on a laptop. */
export function WhatChanged({ world, page = false }: { world: World; /** On its own page an empty day offers the way back to the wall. */ page?: boolean }) {
  const { changed, moves, pair } = world;
  const notice = recordNotice(changed);
  return (
    <div className="grid content-start gap-[12px]">
      {notice ? <Notice {...notice} /> : null}
      {changed.charts === 0 ? (
        <section className="terminal-panel rounded-card">
          <EmptyState icon={PieChart} group="research" line="Nothing turned today" action={page ? <Action quiet href="/world">{`See all ${world.charts}`}</Action> : undefined} />
        </section>
      ) : null}
      {changed.groups.map(({ title, parts }) => (
        <Card key={title} title={title}>
          {parts.map((part) => (
            <div key={part.title ?? title} className="grid gap-[6px]">
              {part.title ? <GroupLabel>{part.title}</GroupLabel> : null}
              <TrendTiles alone label={part.title ? `${title}, ${part.title}` : title} tiles={part.turns.map(({ dir, ...turn }) => ({ ...turn, mark: dir }))} />
            </div>
          ))}
        </Card>
      ))}
      {moves.length ? (
        <Card title="Biggest moves, 20 days" note="The largest in each market, over 20 trading days">
          <MoveBars wholeNames label="Biggest moves, 20 days" rows={bars(moves)} />
        </Card>
      ) : null}
      {pair ? (
        <Card title="A pair that disagrees" note={pair.same ? 'They usually lean the same way' : 'They usually lean opposite ways'}>
          <MoveBars wholeNames label="A pair that disagrees" rows={bars(pair.moves)} />
        </Card>
      ) : null}
    </div>
  );
}
