'use client';

import { useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { Action, ICON } from '@/components/ScreenKit';
import { isSaved, QUEUE_EVENT, toggleSave, type SavedKind } from '@/lib/research-queue';

interface SaveButtonProps {
  symbol: string;
  kind?: SavedKind;
  label?: string;
  score?: number;
  price?: number;
}

/**
 * Save-to-research-queue toggle. Snapshots the current score + price so the queue can show
 * what changed since you saved it. Listens for the queue event so every Save button + the
 * queue stay in sync within the tab. It is the kit's quiet toggle (mockups/ticker-more.html): the words
 * stay as they are, and saved is said by the pressed look, the tick in the bookmark and aria-pressed.
 */
export function SaveButton({ symbol, kind = 'ticker', label, score, price }: SaveButtonProps) {
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setSaved(isSaved(symbol));
    const sync = () => setSaved(isSaved(symbol));
    window.addEventListener(QUEUE_EVENT, sync);
    return () => window.removeEventListener(QUEUE_EVENT, sync);
  }, [symbol]);

  const onClick = () => {
    setSaved(toggleSave({ symbol, kind, label, savedScore: score, savedPrice: price, savedAt: new Date().toISOString() }));
  };

  const Icon = saved ? BookmarkCheck : Bookmark;
  return (
    <Action pressed={saved} onClick={onClick}>
      <Icon aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
      {kind === 'ticker' ? 'Save for research' : 'Save'}
    </Action>
  );
}
