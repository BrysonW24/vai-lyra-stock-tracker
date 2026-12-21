'use client';

import { useState } from 'react';
import { menuGroups } from '@/lib/nav-pages';
import type { ExploreBucketId } from '@/components/ExploreMenu';
import { GLASS, H2, INK, INK_2, SECTION } from './landing-style';

/** Each group's tile colours, as the mockup draws them: the same five groups as the app's menu. */
const TILE: Record<ExploreBucketId, [string, string]> = {
  desk: ['#4c86ff', '#1650d0'],
  discover: ['#35c48a', '#0f7a4d'],
  research: ['#eba94d', '#a85c08'],
  practice: ['#a58af0', '#6a3fc4'],
  learn: ['#7c8ba1', '#3f4d60'],
};
const tile = ([from, to]: [string, string]) => ({ background: `linear-gradient(145deg, ${from}, ${to})`, boxShadow: `0 10px 18px -10px ${to}, inset 0 1px 0 rgba(255,255,255,0.45)` });

/** How many tools a phone shows before "+N more". A group this small or smaller shows them all. */
const PHONE_ROW = 4;

/**
 * Every tool in Lyra, by the menu's own groups. The names, the groups and the count all come from the
 * list the app's menu reads (src/lib/nav-pages.ts), so a page added to the menu shows here too. On a
 * phone a long group shows its first three and a "+N more" tile that opens the rest.
 */
export function ToolBands({ briefingOn }: { briefingOn: boolean }) {
  const groups = menuGroups(briefingOn);
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  return (
    <section aria-labelledby="welcome-tools" className={SECTION}>
      <h2 id="welcome-tools" className={`mb-[18px] ${H2}`}>
        {total} tools
      </h2>
      <div className="grid gap-3">
        {groups.map((group) => {
          const GroupIcon = group.icon;
          const folds = group.items.length > PHONE_ROW && !open.has(group.id);
          const hidden = group.items.length - (PHONE_ROW - 1);
          return (
            <div key={group.id} className={`${GLASS} grid items-center gap-[14px] p-[14px] lg:grid-cols-[190px_1fr] lg:gap-2 lg:px-[18px] lg:py-4`}>
              <h3 className={`flex items-center gap-3 ${INK}`}>
                <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[13px] text-white lg:h-14 lg:w-14 lg:rounded-[16px]" style={tile(TILE[group.id])}>
                  <GroupIcon size={26} strokeWidth={1.75} />
                </span>
                <span className="flex-1 text-[18px] font-bold tracking-[-0.01em] lg:flex-none">{group.label}</span>
                <span className={`rounded-full bg-[#788caa]/15 px-[9px] py-px text-[13px] font-[650] ${INK_2}`}>
                  <span className="sr-only">Tools in this group: </span>
                  {group.items.length}
                </span>
              </h3>
              <ul className="grid list-none grid-cols-4 gap-x-[2px] gap-y-[10px] lg:grid-cols-7 lg:gap-x-1 lg:gap-y-[14px]">
                {group.items.map((item, index) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.href} className={`text-center text-[13px] leading-[1.25] ${INK} ${folds && index >= PHONE_ROW - 1 ? 'hidden lg:block' : ''}`}>
                      <span aria-hidden className="mx-auto mb-[6px] grid h-[46px] w-[46px] place-items-center rounded-[13px] text-white" style={tile(TILE[group.id])}>
                        <Icon size={22} strokeWidth={1.75} />
                      </span>
                      {item.label}
                    </li>
                  );
                })}
                {folds ? (
                  <li className="text-center text-[13px] leading-[1.25] lg:hidden">
                    <button type="button" aria-label={`Show ${hidden} more in ${group.label}`} onClick={() => setOpen((was) => new Set(was).add(group.id))} className={`w-full ${INK}`}>
                      <span className="mx-auto mb-[6px] grid h-[46px] w-[46px] place-items-center rounded-[13px] bg-[#788caa]/20 text-[15px] font-[650]">+{hidden}</span>
                      more
                    </button>
                  </li>
                ) : null}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
