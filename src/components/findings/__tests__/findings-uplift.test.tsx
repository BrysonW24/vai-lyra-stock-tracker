// @vitest-environment jsdom
/**
 * The Explore: Findings mockup: the Example notice first while nothing is the reader's own, findings as
 * compact rows with a status word from the lifecycle, and an opened finding that reads top to bottom -
 * status, scores, evidence, what could be wrong (the finding's own risks), the connections map and Open.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ inv: null as string | null, pushed: [] as string[] }));

vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: (url: string) => nav.pushed.push(url), refresh: () => {} }),
  usePathname: () => '/findings',
  useSearchParams: () => new URLSearchParams(nav.inv ? { inv: nav.inv } : {}),
}));

import { FindingCard, STATE_WORD } from '@/components/findings/FindingCard';
import { FindingsFeed } from '@/components/findings/FindingsFeed';
import { InvestigationDrawerStack } from '@/components/findings/InvestigationDrawerStack';
import { DEMO_FINDINGS } from '@/lib/findings/demo-findings';
import type { Finding } from '@/lib/findings/types';

afterEach(() => {
  cleanup();
  nav.inv = null;
  nav.pushed = [];
});

const finding = DEMO_FINDINGS.find((f) => f.symbol && f.risks.length && f.evidence.length)!;
const open = (f: Finding, mapLink?: boolean) =>
  render(<InvestigationDrawerStack finding={f} stack={[{ type: 'finding', id: f.id }]} onPush={() => {}} onBack={() => {}} onClose={() => {}} mapLink={mapLink} />);

describe('Findings, as drawn', () => {
  it('puts the Example notice first when none of the findings are the reader own', () => {
    const { container } = render(<FindingsFeed />);
    const notice = (screen.getByText('Example findings').closest('[role="status"]')!.textContent ?? '').replace(/\s+/g, ' ');
    expect(notice).toContain('Lyra has no findings for you yet.');
    expect(container.textContent!.indexOf('Example findings')).toBeLessThan(container.textContent!.indexOf(DEMO_FINDINGS[0]!.title));
    // Every example row carries the Example mark: the findings and their companies are made up.
    const rows = container.querySelectorAll('li button');
    expect(rows.length).toBe(DEMO_FINDINGS.length);
    for (const row of rows) expect(row.querySelector('[data-mark="example"]')).not.toBeNull();
  });

  it('shows no Example notice once the findings are the reader own, and names where they came from', () => {
    const { container } = render(<FindingsFeed findings={[finding]} />);
    expect(screen.queryByText('Example findings')).toBeNull();
    expect(container.querySelector('[data-mark="example"]')).toBeNull();
    expect(container.textContent).toContain('Built from your alerts.');
  });

  it('draws a finding as a row: title, symbol, status word and score', () => {
    render(<FindingCard finding={finding} onOpen={() => {}} />);
    const row = screen.getByRole('button');
    expect(row.textContent).toContain(finding.title);
    expect(row.textContent).toContain(finding.symbol!);
    expect(row.textContent).toContain(STATE_WORD[finding.state]);
    expect(row.textContent).toContain(String(finding.scores.total));
    expect(row.className).toContain('min-h-[60px]');
  });

  it('words every lifecycle status, and draws Review risk as Risk in caution', () => {
    expect(Object.keys(STATE_WORD).sort()).toEqual(['Deep research candidate', 'Monitor', 'Paper-bot research queue', 'Review risk', 'Watchlist candidate']);
    render(<FindingCard finding={{ ...finding, state: 'Review risk' }} onOpen={() => {}} />);
    expect(screen.getByText('Risk').className).toContain('text-accent');
  });

  it('opens a finding top to bottom: status, scores, evidence, what could be wrong, the map and Open', () => {
    const { container } = open(finding);
    const text = container.textContent!;
    const order = ['Status', 'Scores', 'Evidence', 'What could be wrong'].map((h) => text.indexOf(h));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(screen.getByText(`Found ${new Date(finding.createdAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Sydney' })}`)).toBeTruthy();
    for (const ev of finding.evidence) expect(screen.getByText(ev.summary)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See it on the connections map' }).getAttribute('href')).toBe('/graph');
    expect(screen.getByRole('link', { name: `Open ${finding.symbol}` }).getAttribute('href')).toBe(`/tickers/${finding.symbol}`);
  });

  it('lists what could be wrong from the finding own risks, and each opens its layer', () => {
    const pushed: unknown[] = [];
    render(<InvestigationDrawerStack finding={finding} stack={[{ type: 'finding', id: finding.id }]} onPush={(i) => pushed.push(i)} onBack={() => {}} onClose={() => {}} />);
    const wrong = screen.getByText('What could be wrong').parentElement!;
    const labels = within(wrong).getAllByRole('button').map((b) => b.querySelector('span span')?.textContent);
    expect(labels).toEqual(finding.risks.map((r) => r.label));
    fireEvent.click(within(wrong).getAllByRole('button')[0]!);
    expect(pushed).toEqual([{ type: 'risk', id: finding.risks[0]!.id, title: finding.risks[0]!.label }]);
  });

  it('does not link the connections map to itself', () => {
    open(finding, false);
    expect(screen.queryByText('See it on the connections map')).toBeNull();
  });

  it('keeps every line at 12px or more, with the rows open', () => {
    const { container } = open(finding);
    for (const summary of container.querySelectorAll('summary')) fireEvent.click(summary);
    const feed = render(<FindingsFeed />);
    const small = [...container.querySelectorAll('*'), ...feed.container.querySelectorAll('*')].filter((el) => /(^|\s)text-\[(9|10|10\.5|11)px\]/.test(el.getAttribute('class') ?? ''));
    expect(small.map((el) => el.textContent)).toEqual([]);
  });
});
