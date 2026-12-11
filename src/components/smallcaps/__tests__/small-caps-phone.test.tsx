// @vitest-environment jsdom
/**
 * /small-caps on a phone (row 512, V5-047): it was a desktop grid shrunk to fit, with labels cut to
 * "BACKI...", four score cells across and most controls under 44px. This reads the rendered screen:
 * no text under 12px, nothing cut short, every control a 44px target, two score cells across.
 */
import { cleanup, fireEvent, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmergenceShortlist } from '@/components/smallcaps/EmergenceShortlist';
import { SignalIntelligenceBoard } from '@/components/smallcaps/SignalIntelligenceBoard';
import { SmallCapDiscovery } from '@/components/smallcaps/SmallCapDiscovery';
import { ChainExplorer } from '@/components/smallcaps/ChainExplorer';
import { demoDashboardData } from '@/lib/demo-data';
import { buildSignalIntelligence } from '@/lib/signal-intelligence';
import { buildEmergenceShortlist, buildLifecycleCandidates, stageDistribution } from '@/lib/small-cap-lifecycle';
import { buildSmallCapResearchBackend } from '@/lib/small-cap-research';
import { companyChainPosition, traceThemeChain, type CompanyChainPosition, type ValueChain } from '@/lib/value-chain';
import { bucketSmallCaps, getThemes, scoreThemeCompanies } from '@/lib/world-radar';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => '/small-caps', useSearchParams: () => new URLSearchParams() }));
vi.mock('next/link', () => ({
  default: ({ href, children, className, title }: { href: string; children: ReactNode; className?: string; title?: string }) => (
    <a href={href} className={className} title={title}>
      {children}
    </a>
  ),
}));

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The screen as the page builds it, from the same research data. */
function screenParts() {
  const momentum = Object.fromEntries(demoDashboardData.signals.map((s) => [s.symbol, s.score]));
  const shortlist = buildEmergenceShortlist(momentum, 8);
  const distribution = stageDistribution(buildLifecycleCandidates(momentum));
  const intel = buildSignalIntelligence(momentum);
  const chainsByTheme: Record<string, ValueChain> = {};
  for (const theme of getThemes()) {
    const chain = traceThemeChain(theme.slug);
    if (chain && chain.tiers.length > 0) chainsByTheme[theme.slug] = chain;
  }
  const positionsBySymbol: Record<string, CompanyChainPosition> = {};
  for (const candidate of shortlist) {
    const position = companyChainPosition(candidate.symbol);
    if (position) positionsBySymbol[candidate.symbol] = position;
  }
  const scored = scoreThemeCompanies(undefined, momentum).filter((c) => c.sizeBucket === 'small' || c.sizeBucket === 'micro');
  const themesBySlug = Object.fromEntries(getThemes().map((t) => [t.slug, { name: t.name, emoji: t.emoji }]));
  const verticals = getThemes().map((t) => ({ slug: t.slug, name: t.name, emoji: t.emoji, smallCaps: scored.filter((c) => c.theme === t.slug).length }));
  return (
    <>
      <SignalIntelligenceBoard convergence={intel.convergence} stats={intel.stats} generatedAt={intel.generatedAt} />
      <EmergenceShortlist shortlist={shortlist} distribution={distribution} chainsByTheme={chainsByTheme} verticals={verticals} positionsBySymbol={positionsBySymbol} />
      <SmallCapDiscovery buckets={bucketSmallCaps(scored)} themesBySlug={themesBySlug} research={buildSmallCapResearchBackend(demoDashboardData.signals)} />
    </>
  );
}
/** The screen with the first row of each list opened, so what a tap shows is checked too. */
function openScreen() {
  const view = render(screenParts());
  for (const row of view.container.querySelectorAll('button[aria-expanded="false"]')) fireEvent.click(row);
  return view;
}

describe('small caps secondary detail on a tablet (row 644)', () => {
  it('keeps the long chain and research backend available without opening both on first paint', () => {
    const view = render(screenParts());
    expect(view.container.querySelector('#small-cap-chain-map')).toBeNull();
    expect(view.container.querySelector('#small-cap-research-backend')).toBeNull();

    const chainButton = view.getByRole('button', { name: /Show .* value chain/ });
    fireEvent.click(chainButton);
    expect(view.container.querySelector('#small-cap-chain-map')).not.toBeNull();
    expect(chainButton.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(chainButton);
    expect(view.container.querySelector('#small-cap-chain-map')).toBeNull();

    const backendButton = view.getByRole('button', { name: 'Show research backend' });
    fireEvent.click(backendButton);
    expect(view.container.querySelector('#small-cap-research-backend')).not.toBeNull();
    expect(backendButton.getAttribute('aria-expanded')).toBe('true');
  });

  it('reveals the chain after a later shortlist selection', () => {
    const theme = getThemes()[0];
    const chain = traceThemeChain(theme.slug)!;
    const chains = { [theme.slug]: chain };
    const verticals = [{ slug: theme.slug, name: theme.name, emoji: theme.emoji, smallCaps: 2 }];
    const view = render(<ChainExplorer chains={chains} verticals={verticals} followTheme={theme.slug} focusSymbol="FIRST" />);
    expect(view.container.querySelector('#small-cap-chain-map')).toBeNull();
    view.rerender(<ChainExplorer chains={chains} verticals={verticals} followTheme={theme.slug} focusSymbol="SECOND" />);
    expect(view.container.querySelector('#small-cap-chain-map')).not.toBeNull();
  });
});

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
/** Not drawn on a phone: `hidden`, with nothing that shows it again below 768px. */
function hiddenOnPhone(el: Element): boolean {
  for (let at: Element | null = el; at; at = at.parentElement) {
    const classes = classesOf(at);
    if (classes.includes('hidden') && !classes.some((cls) => /^sm:(block|flex|grid|inline|inline-flex|inline-block|table-cell)$/.test(cls))) return true;
  }
  return false;
}
/** Font size in px on a phone, from the size classes an element carries. The page font is 15px. */
const SIZES: Record<string, number> = { xs: 12, sm: 13.125, base: 15, lg: 16.875, xl: 18.75, '2xl': 22.5 };
function phoneSize(el: Element): number | null {
  const classes = classesOf(el);
  const phone = classes.map((cls) => cls.match(/^max-md:text-(xs|sm|base|lg|xl|2xl)$/)).find(Boolean);
  if (phone) return SIZES[phone[1]];
  for (const cls of classes) {
    const px = cls.match(/^text-\[(\d+(?:\.\d+)?)px\]$/);
    if (px) return Number(px[1]);
    const named = cls.match(/^text-(xs|sm|base|lg|xl|2xl)$/);
    if (named) return SIZES[named[1]];
  }
  return null;
}
/** Every piece of text under `root` that would paint under 12px on a phone, as "words (size)". */
function textUnder12(root: Element): string[] {
  const small: string[] = [];
  for (const el of root.querySelectorAll('*')) {
    const words = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent?.trim() ?? '').join(' ').trim();
    if (!words || hiddenOnPhone(el)) continue;
    let size: number | null = null;
    for (let at: Element | null = el; at && size === null; at = at.parentElement) size = phoneSize(at);
    if (size !== null && size < 12) small.push(`${words} (${size}px)`);
  }
  return small;
}
const TARGET = ['max-md:min-h-11', 'max-md:h-11', 'min-h-11', 'min-h-[44px]', 'h-11'];

describe('/small-caps on a phone', () => {
  it('has no text under 12px, with rows closed or open', () => {
    const closed = render(screenParts());
    expect(textUnder12(closed.container)).toEqual([]);
    expect(closed.container.querySelectorAll('[class*="max-md:text-xs"]').length).toBeGreaterThan(20);
    closed.unmount();
    expect(textUnder12(openScreen().container)).toEqual([]);
  });

  it('cuts nothing short: no label, name or figure ends in an ellipsis', () => {
    const { container } = openScreen();
    const cut = [...container.querySelectorAll('*')]
      .filter((el) => !hiddenOnPhone(el) && classesOf(el).some((cls) => cls === 'truncate' || /^line-clamp-\d$/.test(cls)))
      .map((el) => el.textContent);
    expect(cut).toEqual([]);
    // The factor labels that read "BACKI..." and "BOTT..." have room for the whole word.
    // Row 612: at every width, not only on phones, the factor label has room for the whole word and is never cut.
    const factor = [...container.querySelectorAll('span')].find((el) => el.textContent === 'Bottleneck' && classesOf(el).includes('w-28'));
    expect(factor, 'the Bottleneck factor label').toBeTruthy();
    expect(classesOf(factor as Element).some((cls) => /truncate|line-clamp/.test(cls))).toBe(false);
  });

  it('gives each convergence sentence its own line, under the name and the score', () => {
    const { container } = render(screenParts());
    const sentence = container.querySelector('summary span.flex-1');
    expect(sentence?.textContent?.length).toBeGreaterThan(40);
    expect(classesOf(sentence as Element)).toEqual(expect.arrayContaining(['max-md:order-last', 'max-md:basis-full']));
    expect(classesOf(sentence?.parentElement as Element)).toContain('max-md:flex-wrap');
  });

  it('makes every button, link and row a 44px target', () => {
    const { container } = openScreen();
    const controls = [...container.querySelectorAll('button, a[href], summary')].filter((el) => !hiddenOnPhone(el));
    expect(controls.length).toBeGreaterThan(20);
    const small = controls.filter((el) => !classesOf(el).some((cls) => TARGET.includes(cls))).map((el) => el.textContent?.trim().slice(0, 40) || el.getAttribute('aria-label'));
    expect(small).toEqual([]);
  });

  it('never asks a label or a name to fit a box narrower than one of its words', () => {
    const { container } = openScreen();
    // Three across at 320px leaves a 68px box, and one word of an uppercase label ("EMERGING") is wider.
    const tile = [...container.querySelectorAll('p')].find((el) => el.textContent === 'Emerging now');
    const tiles = tile?.parentElement?.parentElement as Element;
    expect(classesOf(tiles)).toEqual(expect.arrayContaining(['grid-cols-1', 'sm:grid-cols-3']));
    expect(classesOf(tiles)).not.toContain('grid-cols-3');
    // Beside the ticker, the theme, the score and the action, a company name was squeezed to a few pixels.
    const names = [...container.querySelectorAll('button[aria-expanded] > span.flex-1')];
    expect(names.length).toBeGreaterThan(5);
    for (const name of names) {
      expect(classesOf(name)).toEqual(expect.arrayContaining(['max-md:order-last', 'max-md:basis-full']));
      expect(classesOf(name.parentElement as Element)).toContain('max-md:flex-wrap');
    }
  });

  it('shows the score cells two across, not four', () => {
    const { container } = openScreen();
    const fourAcross = [...container.querySelectorAll('.grid')].filter((el) => classesOf(el).includes('grid-cols-4'));
    expect(fourAcross.map((el) => el.textContent?.slice(0, 40))).toEqual([]);
  });

  it('an open card says its score is out of 100 and when its research was written (V4-061)', () => {
    const { container } = openScreen();
    const lines = [...container.querySelectorAll('[data-testid="smallcap-score-scale"]')].map((el) => el.textContent ?? '');
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).toMatch(new RegExp(`^Score \\d+ out of 100\\. Research written up to ${RESEARCH_AS_OF}; only momentum is live`));
  });
});
