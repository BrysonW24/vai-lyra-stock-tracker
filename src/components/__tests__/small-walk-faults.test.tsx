/** Four small things a walk of the live app found saying what is not true. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import { WhereYourDataLives } from '@/components/data/WhereYourDataLives';
import { SettingsPanel } from '@/components/SettingsPanel';
import { scoreCadence } from '@/lib/format';
import { calculateRule72, doublingSentence } from '@/lib/calculators';
import { demoDashboardData } from '@/lib/demo-data';
import { fetchAwardsForRecipient } from '@/lib/ingestion/usaspending';

describe('a build with no database', () => {
  it('says scores come from daily prices, not an hourly run', () => {
    expect(scoreCadence(true)).toBe('Recomputed from daily prices.');
    expect(scoreCadence(false)).toBe('Scanned about twice an hour; the score shown is recomputed on daily bars.');
  });

  it('settings claim no database and no scan of names it does not score', () => {
    const scored = demoDashboardData.signals[0];
    const html = renderToStaticMarkup(<SettingsPanel data={{ ...demoDashboardData, mode: 'solo', signals: [scored] }} />);
    expect(html).not.toMatch(/stored in Supabase|>enabled</);
    // The scored names are the rows on open; the names not scored are one chip away.
    expect(html.match(/>Daily</g)).toHaveLength(1);
    expect(html).toContain('All ');
  });

  it('settings on a database keep the scan column', () => {
    const html = renderToStaticMarkup(<SettingsPanel data={{ ...demoDashboardData, mode: 'supabase' }} />);
    expect(html).not.toContain('Supabase');
    expect(html).toContain('>Scanned<');
    // The card on where data lives moved to Stored data, with its words.
    const card = renderToStaticMarkup(<WhereYourDataLives solo={false} />);
    expect(card).toContain('worked out by Lyra');
    expect(card).not.toContain('Supabase');
  });
});

describe('doubling time', () => {
  it.each([-7.85, 0])('is words, not a figure, at %s%%', (rate) => {
    expect(calculateRule72(rate).doublingTimeYears).toBeNull();
    expect(doublingSentence(rate)).toBe('At this rate the money does not double.');
  });

  it('is a figure when money grows', () => {
    expect(doublingSentence(9)).toBe('At 9.0%, money doubles roughly every 8.0 years.');
  });
});

describe('government awards', () => {
  it('drops a different business registered under the same name', async () => {
    const row = (uei: string, id: string) => ({ 'Award ID': id, 'Recipient Name': 'POWELL INDUSTRIES, INC.', 'Recipient UEI': uei, 'Award Amount': 5 });
    const awards = await fetchAwardsForRecipient(
      { symbol: 'POWL', recipient: 'Powell Industries', theme: 'agi-infrastructure' },
      { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ results: [row('VEPWEWJ7J1L5', 'pest'), row('E3B3M9D6NLM8', 'switchgear')] }) }) },
    );
    expect(awards.map((a) => a.id)).toEqual(['usa-powl-switchgear']);
  });
});
