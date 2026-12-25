'use client';

import { ArrowDownUp, ChartNoAxesColumn, Globe, Sparkle, Sunrise, Target } from 'lucide-react';
import type { ReactNode } from 'react';
import { OpeningRow } from '@/components/ScreenKitForms';

// Keep icon components on this side of the client boundary. The row bodies stream from the server.
const rows = {
  // Its closed line is the read's whole first sentence, never cut (Lyra-comms, 21 Dec).
  "Lyra's read": { icon: Sparkle, group: 'research', chevron: 'down', secondWraps: true },
  'Strong setups': { icon: Target, group: 'research', chevron: 'right' },
  'Biggest moves': { icon: ArrowDownUp, group: 'discover', chevron: 'right' },
  'By group': { icon: ChartNoAxesColumn, group: 'discover', chevron: 'right' },
  // Its closed line ends with the day, or days, its count is from, so it is never cut.
  'World markets': { icon: Globe, group: 'discover', chevron: 'right', secondWraps: true },
  'Evening briefing': { icon: Sunrise, group: 'research', chevron: 'right' },
} as const;

export function UpdateRow({ name, second, preview, open, children }: { name: keyof typeof rows; second?: string; preview?: ReactNode; /** Starts open. */ open?: boolean; children: ReactNode }) {
  return (
    <OpeningRow name={name} second={second} preview={preview} open={open} {...rows[name]}>
      {children}
    </OpeningRow>
  );
}
