// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { buildDailyBrief } from '@/lib/daily-brief';
import { demoDashboardData } from '@/lib/demo-data';
import { demoMarketContext } from '@/lib/market-context';
import { BriefAiNarration } from '../BriefAiNarration';

const settings = vi.hoisted(() => ({ ai: { mode: 'hosted', provider: 'openai', apiKey: '' }, signedIn: false }));
vi.mock('@/lib/account', () => ({ loadAi: () => settings.ai }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => settings.signedIn }));
vi.mock('@/lib/usage-store', () => ({ bumpAiUsage: vi.fn() }));

const full = buildDailyBrief(demoDashboardData, demoMarketContext);
const marketOnly = buildDailyBrief({ ...demoDashboardData, portfolio: [], watchlist: [] }, demoMarketContext);
const posted = () => vi.mocked(fetch).mock.calls.map(([, init]) => JSON.parse(String(init?.body)) as { brief: typeof full; asked: boolean });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.localStorage.clear(); settings.ai = { mode: 'hosted', provider: 'openai', apiKey: '' }; settings.signedIn = false; });

describe('BriefAiNarration request payload', () => {
  it('keeps a no-key Solo capability probe market-only and does not repeat it for a book change', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => ({ ok: false, reason: 'on_request' }) }));
    const view = render(<BriefAiNarration brief={full} marketBrief={marketOnly} />);
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0]).toMatchObject({ asked: false, brief: marketOnly });
    expect(JSON.stringify(posted()[0])).not.toContain('your book');
    view.rerender(<BriefAiNarration brief={{ ...full, headline: `${full.headline} private change` }} marketBrief={marketOnly} />);
    expect(posted()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Write this brief in plain English/i }));
    await waitFor(() => expect(posted()).toHaveLength(2));
    expect(posted()[1]).toMatchObject({ asked: true, brief: marketOnly });
  });

  it('preserves full automatic briefs for BYOK and signed-in readers', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => ({ ok: false, reason: 'no_key' }) }));
    settings.ai = { mode: 'byo', provider: 'openai', apiKey: 'synthetic-test-key' };
    const view = render(<BriefAiNarration brief={full} marketBrief={marketOnly} />);
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0].brief.headline).toContain('your book');
    view.unmount();
    vi.mocked(fetch).mockClear();
    settings.ai = { mode: 'hosted', provider: 'openai', apiKey: '' };
    settings.signedIn = true;
    render(<BriefAiNarration brief={full} marketBrief={marketOnly} />);
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0].brief.headline).toContain('your book');
  });
});
