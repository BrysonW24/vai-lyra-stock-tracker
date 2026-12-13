// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarketUniverseSelector } from '@/components/onboarding/MarketUniverseSelector';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const show = () => render(<MarketUniverseSelector selection={{} as never} onChange={() => {}} onNext={() => {}} />);

describe('setup states how many names are scanned', () => {
  it('uses the live count', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, count: 97, coverage: { listed: 100, scored: 94, priceOnly: 3 } })));
    const { container } = show();
    expect(await screen.findByText(/Scored on the last completed scan: 94 of 100 listed names\. Prices only: 3\./)).toBeTruthy();
    expect(container.textContent).not.toContain('97 US');
    expect(container.textContent).not.toContain('~100');
  });

  it('states no figure, and says why, when there is no count', async () => {
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('offline')));
    const { container } = show();
    expect(await screen.findByText(/Coverage counts are unavailable for the last completed scan/)).toBeTruthy();
    expect(container.textContent).not.toMatch(/100/);
  });
});
