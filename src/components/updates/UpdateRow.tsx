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
  'World markets': { icon: Globe, group: 'discover', chevron: 'right' },
  'Evening briefing': { icon: Sunrise, group: 'research', chevron: 'right' },
} as const;

export function UpdateRow({ name, second, preview, children }: { name: keyof typeof rows; second?: string; preview?: ReactNode; children: ReactNode }) {
  return (
    <OpeningRow name={name} second={second} preview={preview} {...rows[name]}>
      {children}
    </OpeningRow>
  );
}
