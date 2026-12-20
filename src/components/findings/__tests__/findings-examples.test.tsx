// @vitest-environment jsdom
/**
 * #1104's fixes: the examples name no real company, an opened example says it is one on every layer
 * (a ?inv= link opens a layer with no list behind it), one set of status words everywhere, a status
 * can be set back to Watching, and a failed read of saved statuses is said.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ inv: null as string | null }));
vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/findings',
  useSearchParams: () => new URLSearchParams(nav.inv ? { inv: nav.inv } : {}),
}));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));

import { FindingsFeed } from '@/components/findings/FindingsFeed';
import { InvestigationDrawerStack } from '@/components/findings/InvestigationDrawerStack';
import { DEMO_FINDINGS, EXAMPLE_SYMBOLS } from '@/lib/findings/demo-findings';
import { buildInvestigationGraph } from '@/lib/findings/graph';
import { encodeStack } from '@/lib/findings/stack';
import { FEED_SECTION_LABELS, STATE_WORD, type DrawerStackItem } from '@/lib/findings/types';

afterEach(() => {
  cleanup();
  nav.inv = null;
  vi.unstubAllGlobals();
});

const example = DEMO_FINDINGS.find((f) => f.evidence.some((e) => e.rawPayload))!;
const evidence = example.evidence.find((e) => e.rawPayload)!;
const viaLink = (stack: DrawerStackItem[]) => {
  nav.inv = encodeStack(stack);
  return render(<FindingsFeed />);
};
const dialog = () => screen.getByRole('dialog', { name: 'Investigation detail' });

describe('the example findings name no real company', () => {
  const text = JSON.stringify(DEMO_FINDINGS);

  it('uses only made-up tickers, each carrying a digit, so none can be a listed code', () => {
    for (const symbol of EXAMPLE_SYMBOLS) expect(symbol).toMatch(/\d/);
    for (const f of DEMO_FINDINGS) expect(EXAMPLE_SYMBOLS).toContain(f.symbol);
    const companies = DEMO_FINDINGS.flatMap((f) => f.entities.filter((e) => e.type === 'company'));
    for (const c of companies) {
      expect(EXAMPLE_SYMBOLS).toContain(c.id);
      expect(c.name).toMatch(/^Example /);
    }
  });

  it('names its sources as examples, with no link to a real site', () => {
    for (const e of DEMO_FINDINGS.flatMap((f) => f.evidence)) {
      expect(e.sourceName).toMatch(/example/i);
      expect(e.sourceUrl).toBeUndefined();
    }
    expect(text).not.toMatch(/https?:/);
  });

  it('carries none of the real names it used to', () => {
    expect(text).not.toMatch(/BlackSky|SoundHound|Planet Labs|USAspending|SAM\.gov|Department of Defense|\bBKSY\b|\bSOUN\b|"PL"/);
  });

  it('builds the demo connections map from the same made-up companies', () => {
    const graph = buildInvestigationGraph();
    for (const node of graph.nodes.filter((n) => n.type === 'company')) expect(EXAMPLE_SYMBOLS).toContain(node.id);
  });
});

describe('an opened example says so on every layer', () => {
  it('marks the opened finding, with no Found date and no Open link, from a ?inv= link', () => {
    viaLink([{ type: 'finding', id: example.id }]);
    const sheet = dialog();
    expect(sheet.querySelector('[data-label="example"]')?.textContent).toContain('A made-up example, not a finding for you.');
    expect(within(sheet).queryByText(/^Found /)).toBeNull();
    expect(within(sheet).queryByRole('link', { name: `Open ${example.symbol}` })).toBeNull();
  });

  it('marks the evidence layer and the source-record layer', () => {
    viaLink([{ type: 'finding', id: example.id }, { type: 'evidence', id: evidence.id }]);
    expect(dialog().querySelector('[data-label="example"]')).not.toBeNull();
    cleanup();
    viaLink([{ type: 'finding', id: example.id }, { type: 'evidence', id: evidence.id }, { type: 'source_record', id: evidence.id }]);
    expect(dialog().querySelector('[data-label="example"]')).not.toBeNull();
  });

  it('marks the rows with the Example mark', () => {
    const { container } = render(<FindingsFeed />);
    const rows = container.querySelectorAll('li button');
    expect(rows.length).toBe(DEMO_FINDINGS.length);
    for (const row of rows) expect(row.querySelector('[data-mark="example"]')).not.toBeNull();
  });

  it('keeps the Found date, Open link and no mark on a reader own finding', () => {
    const own = { ...example, id: 'evt-own' };
    render(<InvestigationDrawerStack finding={own} stack={[{ type: 'finding', id: own.id }]} onPush={() => {}} onBack={() => {}} onClose={() => {}} />);
    expect(dialog().querySelector('[data-label="example"]')).toBeNull();
    expect(within(dialog()).getByText(/^Found /)).toBeTruthy();
    expect(within(dialog()).getByRole('link', { name: `Open ${own.symbol}` })).toBeTruthy();
  });
});

describe('one set of status words', () => {
  const live = DEMO_FINDINGS.map((f) => ({ ...f, id: `own-${f.id}` }));

  it('prints STATE_WORD on the Set status buttons, Watching included', () => {
    nav.inv = encodeStack([{ type: 'finding', id: live[0]!.id }]);
    render(<FindingsFeed findings={live} />);
    const buttons = [...dialog().querySelectorAll('button')].map((b) => b.textContent);
    for (const word of Object.values(STATE_WORD)) expect(buttons).toContain(word);
    expect(buttons).not.toContain('Paper-bot research queue');
    expect(buttons).not.toContain('Deep research candidate');
    expect(buttons).not.toContain('Monitor');
  });

  it('labels the practice-queue group and its filter chip with the same word', () => {
    expect(FEED_SECTION_LABELS.paper_bot_queue).toBe(STATE_WORD['Paper-bot research queue']);
    const { container } = render(<FindingsFeed findings={live} />);
    // explore-findings.html draws no group headings: the chip is the group's one label.
    expect(screen.getByRole('button', { name: STATE_WORD['Paper-bot research queue'] }).getAttribute('aria-pressed')).toBe('false');
    expect(container.textContent).not.toMatch(/Paper-bot research queue/);
  });

  it('lets a reader set a finding back to Not reviewed', async () => {
    const posted: unknown[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string }) => {
      posted.push(JSON.parse(init.body));
      return { json: async () => ({ ok: true }) };
    }));
    const promoted = { ...live[0]!, state: 'Watchlist candidate' as const };
    render(<InvestigationDrawerStack finding={promoted} stack={[{ type: 'finding', id: promoted.id }]} onPush={() => {}} onBack={() => {}} onClose={() => {}} enableLifecycle />);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Not reviewed' }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ findingKey: promoted.id, state: 'Monitor' });
  });
});

describe('saved statuses that could not be read', () => {
  it('says so above the reader own findings', () => {
    render(<FindingsFeed findings={DEMO_FINDINGS.map((f) => ({ ...f, id: `own-${f.id}` }))} statusesUnavailable />);
    const notice = (screen.getByText('Your saved statuses could not be loaded').closest('[role="status"]')!.textContent ?? '').replace(/\s+/g, ' ');
    expect(notice).toContain('Findings you dismissed or set a status on may show here as new.');
  });

  it('says nothing when they loaded', () => {
    render(<FindingsFeed findings={DEMO_FINDINGS.map((f) => ({ ...f, id: `own-${f.id}` }))} />);
    expect(screen.queryByText('Your saved statuses could not be loaded')).toBeNull();
  });
});
