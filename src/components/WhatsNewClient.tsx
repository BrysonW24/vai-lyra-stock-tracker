'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ProductUpdatesTimeline } from '@/components/ProductUpdatesTimeline';
import { IdeasBoard } from '@/components/community/IdeasBoard';
import { ScoutFeed } from '@/components/community/ScoutFeed';
import { ScoutProposals } from '@/components/community/ScoutProposals';
import { Chips, PageHeader } from '@/components/ScreenKitForms';
import { RELEASES } from '@/lib/version';

type Tab = 'updates' | 'ideas' | 'scout';

const TABS: { value: Tab; label: string }[] = [
  { value: 'updates', label: 'Updates' },
  { value: 'ideas', label: 'Ideas' },
  { value: 'scout', label: 'Scout' },
];

/** Ideas and Scout answer different questions, so each says which; Updates needs no line. */
const HELP: Partial<Record<Tab, string>> = {
  ideas: 'Features readers want Lyra to build.',
  scout: 'New directions Lyra spotted in public sources.',
};

/**
 * The /whats-new surface (learn-whats-new-v3.html): the title with how many updates so far, three chips, then the chosen list.
 * Product Updates is the one true changelog, generated from RELEASES. Ideas is PURELY the community
 * board: what people want built inside Lyra, votable without an account. Scout is everything external:
 * the AI scout's proposal cards plus the perception stream of what it read. The split is doctrine, not
 * layout: an external news signal must never appear on the Ideas tab. Deep-linkable via ?tab=ideas /
 * ?tab=scout. The version is on the newest release's row, so the header no longer repeats it.
 * Ideas and Scout keep their own lists: ideas-scout.html, their render, is marked "mockup v1, not built".
 */
export function WhatsNewClient() {
  const params = useSearchParams();
  const initial = params.get('tab');
  const [tab, setTab] = useState<Tab>(initial === 'ideas' ? 'ideas' : initial === 'scout' ? 'scout' : 'updates');

  return (
    <div className="mx-auto w-full max-w-2xl space-y-3 xl:max-w-[1160px]">
      {/* What's New lives in Learn (its bucket, and the render's "Learn: What's New"): back goes
          there, as Learn's other pages do. */}
      <PageHeader title="What's New" sub={`${RELEASES.length.toLocaleString('en-AU')} updates so far`} backHref="/education" />
      <Chips label="Show" value={tab} onChange={setTab} options={TABS} />
      {HELP[tab] ? <p className="text-sub text-ink-2">{HELP[tab]}</p> : null}

      {tab === 'updates' && <ProductUpdatesTimeline />}
      {tab === 'ideas' && (
        <div className="max-w-2xl">
          <IdeasBoard />
        </div>
      )}
      {tab === 'scout' && (
        <div className="max-w-2xl space-y-3">
          <ScoutFeed />
          <ScoutProposals />
        </div>
      )}
    </div>
  );
}
