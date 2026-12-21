/** No reader of backing is left on the example rows: Ask's convergence tool, Home's list and an opened name. */
import { describe, expect, it } from 'vitest';
import { readConvergence } from '@/lib/ai/tools';
import { GOV_AWARDS } from '@/lib/gov-awards';
import { buildEmergenceShortlist } from '@/lib/small-cap-lifecycle';
import { buildSmallCapDetail } from '@/lib/small-caps-view';
import { SMART_MONEY, isExampleRow } from '@/lib/smart-money';

describe('example rows reach no reader of backing', () => {
  it("leaves them out of Ask's convergence tool", async () => {
    const { convergence } = await readConvergence(100, 1);
    const points = convergence.flatMap((c) => c.points);
    expect(points.length).toBeGreaterThan(0);
    const examples = [...GOV_AWARDS.map((a) => a.summary), ...SMART_MONEY.filter(isExampleRow).map((s) => s.catalyst)];
    for (const point of points) expect(examples, point.headline).not.toContain(point.detail);
  });

  it("lists on Home's government backing only names with a government source that is not an example", () => {
    const listed = buildEmergenceShortlist({}, 24).filter((c) => c.backing.government);
    expect(listed.length).toBeGreaterThan(0);
    for (const c of listed) expect(c.backing.sources.some((s) => s.kind === 'government' && !s.example), c.symbol).toBe(true);
    for (const symbol of ['POWL', 'CAMT', 'HSAI', 'FLNC', 'APLD', 'SERV']) expect(listed.map((c) => c.symbol)).not.toContain(symbol);
  });

  it('gives Serve Robotics no investor, and Intuitive Machines its NASA award', () => {
    expect(JSON.stringify(buildSmallCapDetail('SERV', [])!.evidence)).not.toContain('Nvidia');
    const lunr = buildSmallCapDetail('LUNR', [])!.evidence.find((line) => line.name === 'Disclosed backing')!.second;
    expect(lunr).toContain('NASA');
  });
});
