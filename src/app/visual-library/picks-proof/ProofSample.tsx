'use client';

import { useState } from 'react';
import { ProofCard, ProofFailed } from '@/components/track-record/ProofCard';
import { ProofIdeas } from '@/components/track-record/ProofIdeas';
import type { PicksProof } from '@/lib/picks-proof';

/** One state of the card, and the list its last row opens. Null is a read that failed. `at` keeps the days still. */
export function ProofSample({ proof, at, list = false }: { proof: PicksProof | null; at: string; list?: boolean }) {
  const [open, setOpen] = useState(list);
  if (!proof) return <ProofFailed trying={false} onRetry={() => {}} />;
  const now = new Date(at);
  return open ? <ProofIdeas proof={proof} now={now} onBack={() => setOpen(false)} /> : <ProofCard proof={proof} now={now} onOpen={() => setOpen(true)} />;
}
