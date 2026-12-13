import { describe, expect, it } from 'vitest';
import { MARKET_STORY } from '../market-story';
import type { Fact } from '@/lib/market-story/types';

const facts: Fact[] = [
  { id: 'index', kind: 'index_move', beat: 'moved', text: 'The S&P 500 fell 1.2%.', values: {}, observedAt: '2026-12-12T21:00:00Z', source: { name: 'Lyra market snapshot', url: '/markets' }, symbols: [] },
  { id: 'name', kind: 'name_read', beat: 'yours', text: 'NVDA scored 78 on the scan.', values: {}, observedAt: '2026-12-12T21:00:00Z', source: { name: 'Lyra scan', url: '/scan' }, symbols: ['NVDA'] },
];
const output = (sentences: unknown[]) => JSON.stringify({ sentences });

describe('market story model contract', () => {
  it('pins a versioned fact-only prompt and accepts a grounded rephrase with its fact id', () => {
    const rendered = MARKET_STORY.render({ facts });
    expect(rendered.prompt).toContain('index');
    expect(rendered.prompt).not.toContain('test-secret');
    expect(MARKET_STORY.promptVersion).toBe('market-story-v1');
    const checked = MARKET_STORY.check(output([{ factIds: ['index'], text: 'The S&P 500 fell 1.2%.' }]), { facts }, rendered);
    expect(checked.status).toBe('ok');
    if (checked.status === 'ok') expect(checked.value).toEqual([
      { id: 'index', text: 'The S&P 500 fell 1.2%.', authored: true },
      { id: 'name', text: facts[1]!.text, authored: false },
    ]);
  });

  it.each([
    ['invented figure', 'The S&P 500 fell 9.9%.'],
    ['invented name', 'Tesla and the S&P 500 fell 1.2%.'],
    ['invented cause', 'The S&P 500 fell 1.2% because of rates.'],
    ['advice', 'Buy the S&P 500 after it fell 1.2%.'],
  ])('falls back for %s while retaining another checked line', (_label, bad) => {
    const checked = MARKET_STORY.check(output([
      { factIds: ['index'], text: bad },
      { factIds: ['name'], text: 'NVDA scored 78 on the scan.' },
    ]), { facts }, MARKET_STORY.render({ facts }));
    expect(checked.status).toBe('ok');
    if (checked.status === 'ok') expect(checked.value[0]).toEqual({ id: 'index', text: facts[0]!.text, authored: false });
  });

  it.each([
    ['not JSON', 'hello'],
    ['unknown fact', output([{ factIds: ['forged'], text: 'hello' }])],
    ['duplicate fact', output([{ factIds: ['index'], text: facts[0]!.text }, { factIds: ['index'], text: facts[0]!.text }])],
    ['multiple facts', output([{ factIds: ['index', 'name'], text: facts[0]!.text }])],
  ])('refuses %s rather than returning model prose', (_label, text) => {
    expect(MARKET_STORY.check(text, { facts }, MARKET_STORY.render({ facts })).status).toBe('refused');
  });
});
