'use client';

import { useEffect, useState } from 'react';
import { Action } from '@/components/ScreenKit';
import { SUPPORT_EMAIL } from './rows';

const SAYS = { idle: 'Copy the address', copied: 'Copied', failed: 'Could not copy it' } as const;

/**
 * Copies the support address, for a reader whose browser opens no mail app. The address stays in sight
 * under it at every width (ruling 21 Dec), so one that cannot be copied can still be read and typed.
 */
export function CopyAddress() {
  const [said, setSaid] = useState<keyof typeof SAYS>('idle');

  useEffect(() => {
    if (said === 'idle') return;
    const back = window.setTimeout(() => setSaid('idle'), 4000);
    return () => window.clearTimeout(back);
  }, [said]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setSaid('copied');
    } catch {
      setSaid('failed');
    }
  }

  return (
    <div className="grid gap-[8px]">
      <Action quiet wide onClick={() => void copy()}>
        {SAYS[said]}
      </Action>
      <span role="status" className="sr-only">
        {said === 'idle' ? '' : SAYS[said]}
      </span>
      <p className="text-center text-sub text-ink-3 [overflow-wrap:anywhere]">{SUPPORT_EMAIL}</p>
    </div>
  );
}
