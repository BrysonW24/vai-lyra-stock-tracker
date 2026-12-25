// @vitest-environment jsdom
/**
 * The Explore: Findings mockup: the Example notice first while nothing is the reader's own, findings as
 * compact rows with a status word from the lifecycle, and an opened finding that reads top to bottom -
 * status and score, evidence, what could be wrong (the finding's own risks), the connections map and Open.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useRef, type AnchorHTMLAttributes } from 'react';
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

import { aboutWords, FindingCard, STATE_WORD } from '@/components/findings/FindingCard';
import { FindingsFeed } from '@/components/findings/FindingsFeed';
import { InvestigationDrawerStack } from '@/components/findings/InvestigationDrawerStack';
import { DEMO_FINDINGS } from '@/lib/findings/demo-findings';
import { findingFromEvent } from '@/lib/findings/from-events';
import type { Finding } from '@/lib/findings/types';
import { useModalDialog } from '@/components/useModalDialog';
import { registerDialog } from '@/lib/focus-trap';
import { OPEN_LAUNCHER_EVENT } from '@/lib/launcher-events';

afterEach(() => {
  cleanup();
  // Set by the test that moves focus into a sheet. Taken off here, so it is gone even when that test fails.
  delete (HTMLElement.prototype as { checkVisibility?: unknown }).checkVisibility;
  nav.inv = null;
  nav.pushed = [];
  window.history.replaceState(null, '', '/findings');
});

const finding = DEMO_FINDINGS.find((f) => f.symbol && f.risks.length && f.evidence.length)!;
const open = (f: Finding, mapLink?: boolean) =>
  render(<InvestigationDrawerStack finding={f} stack={[{ type: 'finding', id: f.id }]} onPush={() => {}} onBack={() => {}} onClose={() => {}} mapLink={mapLink} />);

describe('Findings, as drawn', () => {
  it('puts the Example notice first when none of the findings are the reader own', () => {
    const { container } = render(<FindingsFeed />);
    const notice = (screen.getByText('Example findings').closest('[role="status"]')!.textContent ?? '').replace(/\s+/g, ' ');
    expect(notice).toContain('Lyra has not written real findings for you yet.');
    expect(container.textContent!.indexOf('Example findings')).toBeLessThan(container.textContent!.indexOf(DEMO_FINDINGS[0]!.title));
    // Every example row carries the Example mark: the findings and their companies are made up.
    const rows = container.querySelectorAll('li button');
    expect(rows.length).toBe(DEMO_FINDINGS.length);
    for (const row of rows) expect(row.querySelector('[data-mark="example"]')).not.toBeNull();
  });

  it('puts a tapped finding in the address at once, without asking the server for the page again', () => {
    const { container } = render(<FindingsFeed />);
    fireEvent.click(container.querySelector('li button')!);
    expect(new URLSearchParams(window.location.search).get('inv')).toMatch(/^finding:/);
    expect(nav.pushed).toEqual([]);
  });

  it('shows no Example notice once the findings are the reader own, and names where they came from', () => {
    const { container } = render(<FindingsFeed findings={[finding]} />);
    expect(screen.queryByText('Example findings')).toBeNull();
    expect(container.querySelector('[data-mark="example"]')).toBeNull();
    expect(container.textContent).toContain('Built from your alerts · How it works');
  });

  it('draws a finding as a row: title, the name it is about and the status word, with the score one tap deeper', () => {
    render(<FindingCard finding={finding} onOpen={() => {}} />);
    const row = screen.getByRole('button');
    expect(row.textContent).toContain(finding.title);
    expect(aboutWords(finding).startsWith(`${finding.symbol} · `)).toBe(true);
    expect(row.textContent).toContain(aboutWords(finding));
    expect(row.textContent).toContain(STATE_WORD[finding.state]);
    expect(row.className).toContain('min-h-[60px]');
    // explore-findings.html ends the row on its status: the score is in the opened finding.
    expect(row.querySelector('.numeric')).toBeNull();
    cleanup();
    open(finding);
    expect(screen.getByText('Total').parentElement?.textContent).toBe(`Total${finding.scores.total}`);
  });

  it('words every lifecycle status, and draws Review risk as Risk in caution', () => {
    expect(Object.keys(STATE_WORD).sort()).toEqual(['Deep research candidate', 'Monitor', 'Paper-bot research queue', 'Review risk', 'Watchlist candidate']);
    render(<FindingCard finding={{ ...finding, state: 'Review risk' }} onOpen={() => {}} />);
    expect(screen.getByText('Risk').className).toContain('text-accent');
  });

  it('opens a finding top to bottom: status and score, evidence, what could be wrong, the map and Open', () => {
    const { container } = open(finding);
    const text = container.textContent!;
    const order = ['Status', 'Score', 'Evidence', 'What could be wrong'].map((h) => text.indexOf(h));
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

describe('Findings as explore-findings.html draws it', () => {
  const live = DEMO_FINDINGS.map((f) => ({ ...f, id: `own-${f.id}` }));

  it('says under the Example notice that these show the shape', () => {
    render(<FindingsFeed />);
    const notice = (screen.getByText('Example findings').closest('[role="status"]')!.textContent ?? '').replace(/\s+/g, ' ');
    expect(notice).toContain('These show the shape.');
  });

  it('lists the findings in one card, with no group headings: a chip picks a group', () => {
    const { container } = render(<FindingsFeed findings={live} />);
    expect(container.querySelectorAll('ul').length).toBe(1);
    expect(container.querySelectorAll('li button').length).toBe(live.length);
    expect(screen.queryAllByRole('heading')).toEqual([]);
  });

  it('names each row by its ticker, company and theme, and leaves a bare theme key for the opened finding', () => {
    const voice = DEMO_FINDINGS.find((f) => f.symbol === 'XVOX1')!;
    expect(aboutWords(voice)).toBe('XVOX1 · Example Voice Systems · AI voice infrastructure');
    const own = findingFromEvent({ id: 'e1', type: 'signal_alert', title: 'WDAY strong setup', body: 'b', symbol: 'WDAY', theme: 'space-economy', created_at: '2026-12-10T02:00:00Z', payload: { signal_score: 77 } });
    expect(aboutWords(own)).toBe('WDAY');
  });

  it('ends on the source line: the reader own alerts, or examples written by hand', () => {
    const { container } = render(<FindingsFeed />);
    expect(container.textContent).toContain('Examples written by hand · How it works');
    expect(container.textContent).not.toContain('Built from your alerts');
    cleanup();
    render(<FindingsFeed findings={live} />);
    expect(screen.getByRole('link', { name: 'How it works' }).closest('p')?.textContent).toBe('Built from your alerts · How it works');
  });
});

describe('An opened finding as explore-findings.html draws it', () => {
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Sydney' });
  const first = (f: Finding) => [{ type: 'finding' as const, id: f.id }];
  const row = (root: ParentNode, name: string) => [...root.querySelectorAll('details')].find((d) => d.querySelector('summary')?.textContent?.startsWith(name)) as HTMLDetailsElement;

  it('heads with back, what was found and the name it is about, and Back closes it', () => {
    const onClose = vi.fn();
    render(<InvestigationDrawerStack finding={finding} stack={first(finding)} onPush={() => {}} onBack={() => {}} onClose={onClose} />);
    expect(screen.getByRole('heading', { level: 2, name: finding.title })).toBeTruthy();
    expect(screen.getByText(aboutWords(finding))).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the breadcrumb a layer deeper, with Back one layer and Close', () => {
    const onBack = vi.fn();
    const ev = finding.evidence[0]!;
    render(<InvestigationDrawerStack finding={finding} stack={[...first(finding), { type: 'evidence', id: ev.id, title: ev.sourceName }]} onPush={() => {}} onBack={onBack} onClose={() => {}} />);
    expect(screen.getByRole('navigation').textContent).toContain(ev.sourceName);
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('gives the status and one score, with the six-part score one tap deeper', () => {
    render(<InvestigationDrawerStack finding={finding} stack={first(finding)} onPush={() => {}} onBack={() => {}} onClose={() => {}} />);
    const card = screen.getByRole('region', { name: 'Status and score' });
    expect(card.textContent).toContain(STATE_WORD[finding.state]);
    expect(within(card).getByText(`Found ${day(finding.createdAt)}`)).toBeTruthy();
    expect(within(card).getByText(String(finding.scores.total))).toBeTruthy();
    expect(screen.getByText('Total').closest('details')).toBe(row(document.body, 'The scores'));
    expect(screen.queryByText('Why surfaced')).toBeNull();
  });

  it('writes each piece of evidence with its source and day in words, and opens it a layer deeper', () => {
    const pushed: unknown[] = [];
    render(<InvestigationDrawerStack finding={finding} stack={first(finding)} onPush={(i) => pushed.push(i)} onBack={() => {}} onClose={() => {}} />);
    const evidence = screen.getByRole('region', { name: 'Evidence' });
    for (const ev of finding.evidence) expect(within(evidence).getByText(`${ev.sourceName} · ${day(ev.eventDate)}`)).toBeTruthy();
    expect(evidence.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}|confidence|fresh/);
    const rows = within(evidence).getAllByRole('button');
    expect(rows).toHaveLength(finding.evidence.length);
    for (const button of rows) expect(button.querySelector('svg')).not.toBeNull();
    fireEvent.click(rows[0]!);
    expect(pushed).toEqual([{ type: 'evidence', id: finding.evidence[0]!.id, title: finding.evidence[0]!.sourceName }]);
  });

  it('names what could be wrong with its detail, and leaves the severity to the layer it opens', () => {
    render(<InvestigationDrawerStack finding={finding} stack={first(finding)} onPush={() => {}} onBack={() => {}} onClose={() => {}} />);
    const wrong = screen.getByRole('region', { name: 'What could be wrong' });
    for (const r of finding.risks) expect(within(wrong).getByText(r.detail)).toBeTruthy();
    expect(within(wrong).queryByText(/^(low|medium|high)$/)).toBeNull();
  });

  it('ends on the connections map and Open, the one gradient, with the rest one tap deeper and closed', () => {
    const { container } = render(<InvestigationDrawerStack finding={finding} stack={first(finding)} onPush={() => {}} onBack={() => {}} onClose={() => {}} />);
    expect([...container.querySelectorAll('[class*="lyra-brand-gradient"]')].map((el) => el.textContent)).toEqual([`Open ${finding.symbol}`]);
    const more = screen.getByRole('region', { name: 'More about this finding' });
    const names = ['In short', 'Why it surfaced', 'The scores', 'Timeline', 'Actions'];
    const summaries = [...more.querySelectorAll('summary')].map((summary) => summary.textContent ?? '');
    expect(summaries).toHaveLength(names.length);
    names.forEach((name, i) => expect(summaries[i]!.startsWith(name)).toBe(true));
    for (const details of more.querySelectorAll('details')) expect((details as HTMLDetailsElement).open).toBe(false);
    const text = container.textContent!;
    expect(text.indexOf(`Open ${finding.symbol}`)).toBeLessThan(text.indexOf('In short'));
    const timeline = row(more, 'Timeline');
    expect(timeline.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(timeline.textContent).toContain(day(finding.timeline[0]!.date));
  });

  it('keeps Generate a view under Actions, where it opens the generated view', () => {
    const pushed: unknown[] = [];
    render(<InvestigationDrawerStack finding={finding} stack={first(finding)} onPush={(i) => pushed.push(i)} onBack={() => {}} onClose={() => {}} />);
    const actions = row(document.body, 'Actions');
    actions.open = true;
    fireEvent.click(within(actions).getByRole('button', { name: 'Generate a view' }));
    expect(pushed).toEqual([{ type: 'genui', id: finding.id, title: 'Generated view' }]);
  });

  describe('Ask Lyra, under Actions', () => {
    const alert = { id: 'e1', type: 'signal_alert', title: 'XQTM strong setup', body: 'b', created_at: '2026-12-10T02:00:00Z', payload: { signal_score: 77 } };
    const actionsOf = (f: Finding, example = false) => {
      render(<InvestigationDrawerStack finding={f} stack={first(f)} onPush={() => {}} onBack={() => {}} onClose={() => {}} example={example} />);
      const actions = row(document.body, 'Actions');
      actions.open = true;
      return within(actions);
    };

    it('opens Ask with a question about the name', () => {
      const asked: unknown[] = [];
      const heard = (event: Event) => asked.push((event as CustomEvent).detail);
      window.addEventListener(OPEN_LAUNCHER_EVENT, heard);
      fireEvent.click(actionsOf(findingFromEvent({ ...alert, symbol: 'XQTM' })).getByRole('button', { name: 'Ask Lyra' }));
      window.removeEventListener(OPEN_LAUNCHER_EVENT, heard);
      expect(asked).toEqual([{ slot: 'chat', ask: { card: 'Findings', question: 'What does Lyra have on record for XQTM?', about: 'XQTM' } }]);
    });

    it('is not there on a made-up example, or on a finding about no one name', () => {
      expect(actionsOf(finding, true).queryByText('Ask Lyra')).toBeNull();
      cleanup();
      expect(actionsOf(findingFromEvent({ ...alert, theme: 'space-economy' })).queryByText('Ask Lyra')).toBeNull();
    });
  });

  it('lets the page scroll again, and keeps focus in the sheet, when Back shuts it under one', () => {
    // jsdom lays nothing out, so the sheet would find no visible control to move focus to.
    Object.defineProperty(HTMLElement.prototype, 'checkVisibility', { value: () => true, configurable: true });
    const Sheet = ({ up }: { up: boolean }) => {
      const panel = useRef<HTMLDivElement>(null);
      useModalDialog({ open: up, container: panel, onEscape: () => {} });
      return up ? <div ref={panel} role="dialog" aria-label="Ask Lyra"><button type="button">Close</button></div> : null;
    };
    const page = (drawer: boolean, sheet: boolean) => (
      <>
        <button type="button">The row behind</button>
        <InvestigationDrawerStack finding={finding} stack={drawer ? first(finding) : []} onPush={() => {}} onBack={() => {}} onClose={() => {}} />
        <Sheet up={sheet} />
      </>
    );
    const { rerender } = render(page(false, false));
    screen.getByRole('button', { name: 'The row behind' }).focus();
    rerender(page(true, false));
    rerender(page(true, true));
    expect(document.activeElement?.textContent).toBe('Close');
    rerender(page(false, true));
    expect(document.activeElement?.textContent, 'focus stays in the sheet').toBe('Close');
    expect(document.body.style.overflow, 'still held under the sheet').toBe('hidden');
    rerender(page(false, false));
    expect(document.body.style.overflow).toBe('');
    // What opened the sheet went with the finding, so focus goes to what opened the finding.
    expect(document.activeElement?.textContent).toBe('The row behind');
  });

  it('leaves Escape to a sheet open over it', () => {
    const onClose = vi.fn();
    render(<InvestigationDrawerStack finding={finding} stack={first(finding)} onPush={() => {}} onBack={() => {}} onClose={onClose} />);
    const sheet = document.body.appendChild(document.createElement('div'));
    const shut = registerDialog(sheet);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    shut();
    sheet.remove();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
