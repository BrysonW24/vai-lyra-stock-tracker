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
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, count: 97 })));
    const { container } = show();
    expect(await screen.findByText(/continuously scans 97 top US/)).toBeTruthy();
    expect(container.textContent).not.toContain('~100');
  });

  it('gives no number when there is no count', async () => {
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('offline')));
    const { container } = show();
    await Promise.resolve();
    expect(container.textContent).toContain('Lyra scans a set list of US (NASDAQ/NYSE) tech names - hourly.');
    expect(container.textContent).toContain('The US (NASDAQ/NYSE) tech names Lyra scans are scanned hourly');
    expect(container.textContent).not.toContain('100');
  });
});
