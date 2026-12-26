'use client';

import { TogetherView } from '@/components/portfolio/TogetherCards';
import { made, STATES } from './sample';

const SAMPLES = STATES.map(({ name, names, read, index, limitPct }) => {
  const sample = made(names, index);
  return { name, holdings: sample.holdings, read: read === 'loading' ? undefined : read === 'failed' ? null : sample.read, limitPct: limitPct ?? null };
});

/** Every state of the cards, one under another. */
export function MovesTogetherSamples() {
  return SAMPLES.map(({ name, holdings, read, limitPct }) => (
    <div key={name} data-state={name}>
      <TogetherView holdings={holdings} read={read} limitPct={limitPct} onAgain={() => {}} />
    </div>
  ));
}
