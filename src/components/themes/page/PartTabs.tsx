'use client';

import { useState, type ReactNode } from 'react';
import { Segmented } from '@/components/ScreenKitForms';

/** Deals, Private, Governments: one at a time. The panels come ready drawn, so no facts are sent twice. */
export function PartTabs({ label, tabs }: { label: string; tabs: readonly { name: string; panel: ReactNode }[] }) {
  const [open, setOpen] = useState(tabs[0]?.name ?? '');
  return (
    <div className="grid gap-[12px]">
      <Segmented fit label={label} value={open} onChange={setOpen} options={tabs.map(({ name }) => ({ value: name, label: name }))} />
      {tabs.map(({ name, panel }) => <div key={name} hidden={name !== open}>{panel}</div>)}
    </div>
  );
}
