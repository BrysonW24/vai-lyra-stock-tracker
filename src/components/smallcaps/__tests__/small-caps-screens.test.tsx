// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: () => {} }),
  usePathname: () => '/small-caps',
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/lib/data', () => ({ getDashboardData: vi.fn() }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));

import SmallCapsPage from '@/app/small-caps/page';
import SmallCapNamePage from '@/app/small-caps/[symbol]/page';
import { SmallCapName } from '@/components/smallcaps/SmallCapName';
import { SmallCapsList } from '@/components/smallcaps/SmallCapsList';
import { SupplyChainGraph } from '@/components/supply-chain/SupplyChainGraph';
import { getDashboardData } from '@/lib/data';
import { demoDashboardData } from '@/lib/demo-data';
import { buildSignalIntelligence, topConvergence } from '@/lib/signal-intelligence';
import { REAL_BACKING_ONLY, buildLifecycleCandidates } from '@/lib/small-cap-lifecycle';
import { SMART_MONEY } from '@/lib/smart-money';
import { STAGE_ON_EXAMPLE, buildSmallCapDetail, buildSmallCapsView, plainThemeName, type SmallCapRow } from '@/lib/small-caps-view';
import { THEME_COMPANIES, getTheme, getThemes, scoreThemeCompanies } from '@/lib/world-radar';
import type { SignalRow } from '@/types/scanner';

afterEach(() => {
  cleanup();
  refresh.mockReset();
});

const scan = (symbol: string, score: number, sample: boolean): SignalRow => ({ ...demoDashboardData.signals[0], symbol, score, sample });

const ROWS: SmallCapRow[] = [
  { symbol: 'AAA', name: 'Alpha Launch', theme: 'space-economy', score: 82, sub: 'Launch', several: true },
  { symbol: 'BBB', name: 'Beta Reactors', theme: 'nuclear-uranium', score: 76, sub: 'Small reactors', several: false },
  { symbol: 'CCC', name: 'Gamma Orbit', theme: 'space-economy', score: 71, sub: 'Satellites', several: false },
  { symbol: 'DDD', name: 'Delta Grid', theme: 'power-grid', score: 66, sub: 'Transformers', several: true },
  { symbol: 'EEE', name: 'Epsilon Fuel', theme: 'nuclear-uranium', score: 59, sub: 'Fuel', several: false },
  { symbol: 'FFF', name: 'Zeta Wires', theme: 'power-grid', score: 52, sub: 'Cables', several: false },
  { symbol: 'GGG', name: 'Eta Probes', theme: 'space-economy', score: 41, sub: 'Space economy', several: false },
];
const THEMES = [
  { slug: 'space-economy', label: 'Space' },
  { slug: 'power-grid', label: 'Power grid' },
  { slug: 'nuclear-uranium', label: 'Nuclear' },
  { slug: 'fusion-energy', label: 'Fusion' },
];

const rowSymbols = () => Array.from(document.querySelectorAll('li a[href^="/small-caps/"]')).map((a) => a.getAttribute('href'));
const chip = (name: string) => within(screen.getByRole('group', { name: 'Theme' })).getByText(name);

describe('the small company research, picked out for the screens', () => {
  it('lists the small and micro companies only, best research score first, with every theme as a chip', () => {
    const view = buildSmallCapsView([]);
    const small = scoreThemeCompanies(undefined, {}).filter((c) => c.sizeBucket === 'small' || c.sizeBucket === 'micro');
    expect(view.rows.map((row) => row.symbol)).toEqual(small.map((c) => c.symbol));
    expect(view.rows.map((row) => row.score)).toEqual([...view.rows.map((row) => row.score)].sort((a, b) => b - a));
    expect(view.rows.some((row) => row.symbol === 'NVDA')).toBe(false);
    expect(view.themes.map((theme) => theme.slug)).toEqual(getThemes().map((theme) => theme.slug));
    expect(view.themes.find((theme) => theme.slug === 'nuclear-uranium')?.label).toBe('Nuclear');
    // The chip marks the names the engine finds two or more real kinds of signal on.
    const several = new Set(topConvergence(buildSignalIntelligence({}, undefined, [], REAL_BACKING_ONLY), Number.POSITIVE_INFINITY).map((entry) => entry.entity));
    expect(view.rows.filter((row) => row.several).map((row) => row.symbol)).toEqual(view.rows.filter((row) => several.has(row.symbol)).map((row) => row.symbol));
  });

  it('marks several signals from real signals only: an example backer is never one of the two', () => {
    const marked = buildSmallCapsView([]).rows.filter((row) => row.several).map((row) => row.symbol);
    const withExamples = new Set(topConvergence(buildSignalIntelligence({}), Number.POSITIVE_INFINITY).map((entry) => entry.entity));
    expect(marked.length).toBeGreaterThan(0);
    for (const symbol of marked) expect(withExamples.has(symbol), symbol).toBe(true);
    // Powell's only backer is an example row. With it the engine counts two kinds, without it one.
    expect(withExamples.has('POWL')).toBe(true);
    expect(marked).not.toContain('POWL');
  });

  it.each([true, false])('counts a scan score as price momentum only when the scan row is real (sample=%s)', (sample) => {
    const unscanned = buildSmallCapDetail('POWL', [])!;
    const detail = buildSmallCapDetail('POWL', [scan('POWL', 97, sample)])!;
    const momentum = detail.parts.find((part) => part.name === 'Price momentum');
    if (sample) {
      expect(momentum).toMatchObject({ reading: 'Not measured', share: null });
      expect(detail.score).toBe(unscanned.score);
      expect(buildSmallCapsView([scan('POWL', 97, true)]).rows.find((row) => row.symbol === 'POWL')?.score).toBe(unscanned.score);
    } else {
      expect(momentum).toMatchObject({ reading: 'High', share: 0.97 });
      expect(detail.score).not.toBe(unscanned.score);
    }
  });

  it('says a failed read of the scan, rather than Not measured', () => {
    expect(buildSmallCapDetail('POWL', [], true)!.parts.find((part) => part.name === 'Price momentum')).toMatchObject({ reading: 'Data unavailable', share: null });
  });

  it('reads every part of every name in words, with the figure behind it as its bar', () => {
    for (const { symbol } of buildSmallCapsView([]).rows) {
      const company = scoreThemeCompanies(undefined, {}).find((entry) => entry.symbol === symbol)!;
      const { parts } = buildSmallCapDetail(symbol, [])!;
      expect(parts.map((part) => part.share)).toEqual([company.score.themeFit, company.score.bottleneck, company.score.evidence, null, company.score.financialQuality, company.score.liquidity].map((score) => (score === null ? null : score / 100)));
      for (const part of parts) expect(part.reading, `${symbol} ${part.name}`).toMatch(/[a-z]{2}/);
    }
  });

  it('opens only a small company that is in the research', () => {
    expect(buildSmallCapDetail('NVDA', [])).toBeNull();
    expect(buildSmallCapDetail('NOPE', [])).toBeNull();
    expect(buildSmallCapDetail('powl', [])?.symbol).toBe('POWL');
  });

  it('gives each row the same words after its company as its opened name', () => {
    const view = buildSmallCapsView([]);
    expect(view.rows.length).toBeGreaterThan(0);
    for (const row of view.rows) {
      expect(row.sub.trim().length).toBeGreaterThan(0);
      expect(buildSmallCapDetail(row.symbol, [])?.sub).toBe(`${row.name} · ${row.sub}`);
    }
  });

  it('places the names the 20 Dec walk found misplaced, and gives a plain theme name where no step fits', () => {
    const sub = (symbol: string) => buildSmallCapsView([]).rows.find((row) => row.symbol === symbol)?.sub;
    expect(sub('APLD')).toBe('Data centre REITs and operators');
    expect(sub('LAC')).toBe('Exploration and pre-production development');
    expect(sub('NB')).toBe('Exploration and pre-production development');
    expect(sub('RDW')).toBe('Satellite manufacturers');
    // No value-chain step describes a sidewalk delivery robot or a space station: the research's own words say it.
    expect(sub('SERV')).toBe('Sidewalk delivery robots for Uber Eats');
    expect(sub('VOYG')).toBe('Commercial space station (Starlab) and defence technology');
  });

  it('writes theme names in plain words', () => {
    expect(plainThemeName('Nuclear & Uranium')).toBe('Nuclear and uranium');
    expect(plainThemeName('AGI Infrastructure')).toBe('AGI infrastructure');
  });
});

describe('/small-caps', () => {
  it('opens on the dated notice, the shortlist count, the chips and the top five names', () => {
    render(<SmallCapsList rows={ROWS} themes={THEMES} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Small companies');
    expect(screen.getByText('Small companies, by theme')).toBeTruthy();
    expect(screen.getByText('Written research to June 2026')).toBeTruthy();
    expect(screen.getByText("Scores are research scores, not today's scan.")).toBeTruthy();
    expect(screen.getByText('On the shortlist')).toBeTruthy();
    expect(screen.getByText('7')).toBeTruthy();
    expect(screen.getByText('in 3 themes')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Theme' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['All themes', 'Space', 'Power grid', 'Nuclear', 'Fusion', 'Several signals']);
    expect(rowSymbols()).toEqual(['/small-caps/AAA', '/small-caps/BBB', '/small-caps/CCC', '/small-caps/DDD', '/small-caps/EEE']);
    expect(screen.getByText(/Lyra research, written June 2026/)).toBeTruthy();
    // The render's words and How it works, with no disclaimer in the line: the footer carries it.
    expect(screen.getByRole('link', { name: 'How it works' }).closest('p')?.textContent).toBe('Lyra research, written June 2026 · How it works');
    // Company, then what it does in its theme, as the render's rows read.
    expect(screen.getByText('Alpha Launch · Launch')).toBeTruthy();
    // No primary button on the list: the one gradient is on the opened name.
    expect(document.querySelectorAll('[class*="lyra-brand-gradient"]')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
    expect(rowSymbols()).toHaveLength(7);
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
  });

  it('filters by theme, shows a theme with no names, and goes back to all themes', () => {
    render(<SmallCapsList rows={ROWS} themes={THEMES} />);
    fireEvent.click(chip('Space'));
    expect(rowSymbols()).toEqual(['/small-caps/AAA', '/small-caps/CCC', '/small-caps/GGG']);
    expect(screen.queryByText('On the shortlist')).toBeNull();

    fireEvent.click(chip('Fusion'));
    expect(screen.getByText('No names in this theme yet')).toBeTruthy();
    expect(rowSymbols()).toEqual([]);
    expect(screen.queryByText(/Lyra research, written/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Show all themes' }));
    expect(chip('All themes').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('On the shortlist')).toBeTruthy();
    expect(rowSymbols()).toHaveLength(5);
  });

  it('lists the names with several signals on their own chip', () => {
    render(<SmallCapsList rows={ROWS} themes={THEMES} />);
    fireEvent.click(chip('Several signals'));
    expect(rowSymbols()).toEqual(['/small-caps/AAA', '/small-caps/DDD']);
  });

  it('says a failed read under its heading and offers Try again', () => {
    render(<SmallCapsList rows={[]} themes={[]} failed />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Small companies');
    expect(screen.getByText('Data unavailable')).toBeTruthy();
    expect(screen.getByText('Lyra could not read the small company research.')).toBeTruthy();
    expect(screen.queryByText('On the shortlist')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('keeps showing the research when the scan cannot be read', async () => {
    vi.mocked(getDashboardData).mockResolvedValue({ ...demoDashboardData, mode: 'supabase', signals: [], unavailable: true });
    render(await SmallCapsPage());
    expect(screen.queryByText('Data unavailable')).toBeNull();
    expect(rowSymbols()).toHaveLength(5);
  });
});

describe('/small-caps/<symbol>', () => {
  it('shows the score, its six parts, why it matters and the evidence, with one gradient on Open', () => {
    const detail = buildSmallCapDetail('POWL', [])!;
    render(<SmallCapName detail={detail} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('POWL');
    expect(screen.getByText(detail.sub)).toBeTruthy();
    expect(detail.sub.startsWith('Powell Industries · ')).toBe(true);
    expect(screen.getByText('Research score · June 2026')).toBeTruthy();
    expect(screen.getByText(String(detail.score))).toBeTruthy();
    const scored = within(screen.getByRole('region', { name: 'Research score' }));
    expect(['Fits the theme', 'Sits at a bottleneck', 'Evidence', 'Price momentum', 'Quality', 'Easy to trade'].map((name) => scored.getByText(name).textContent)).toHaveLength(6);
    expect(scored.getByText('Not measured')).toBeTruthy();
    // The score, then its line; each part is a word with a bar, and its figure is said to a screen reader.
    expect(screen.getByText(String(detail.score)).nextElementSibling?.textContent).toBe('Research score · June 2026');
    const evidencePart = detail.parts.find((part) => part.name === 'Evidence')!;
    expect(scored.getByText('Evidence').closest('li')!.textContent).toBe(`Evidence${evidencePart.reading}, ${Math.round(evidencePart.share! * 100)} of 100`);
    expect(scored.getByText(plainThemeName(getTheme('agi-infrastructure')!.name))).toBeTruthy();
    expect(screen.getByText('Why it matters')).toBeTruthy();
    expect(screen.getByText(detail.why)).toBeTruthy();
    const evidence = within(screen.getByRole('region', { name: 'Evidence' }));
    // The research names no backer for Powell: its one backer is an example row, so it is not "disclosed".
    expect(evidence.getByText('Disclosed backing').closest('li')!.textContent).toBe('Disclosed backingNone on record');
    expect(evidence.queryByText(/Hyperscaler/)).toBeNull();
    expect(evidence.getByText('Stage')).toBeTruthy();
    expect(evidence.getByText(/step \d+ of \d+$/)).toBeTruthy();
    const example = screen.getByRole('region', { name: /^Backing/ });
    expect(example.querySelector('[data-mark="example"]')).toBeTruthy();
    expect(within(example).getByText('Hyperscaler data-centre capex')).toBeTruthy();
    expect(within(example).getByText('Not checked against a source.')).toBeTruthy();

    expect(screen.getByRole('link', { name: 'See its value chain' }).getAttribute('href')).toBe('/supply-chain?theme=agi-infrastructure');
    const open = screen.getByRole('link', { name: 'Open POWL' });
    expect(open.getAttribute('href')).toBe('/tickers/POWL');
    const gradients = document.querySelectorAll('[class*="lyra-brand-gradient"]');
    expect(gradients).toHaveLength(1);
    expect(gradients[0]).toBe(open);
  });

  it('never lists an example backer as disclosed backing, on any small company', () => {
    const candidates = buildLifecycleCandidates({});
    const withExample = candidates.filter((candidate) => candidate.backing.sources.some((source) => source.example));
    expect(withExample.length).toBeGreaterThan(0);
    for (const candidate of candidates) {
      const detail = buildSmallCapDetail(candidate.symbol, [])!;
      const fromExamples = candidate.backing.sources.filter((source) => source.example);
      const disclosed = candidate.backing.sources.filter((source) => !source.example);
      // Every example backer is in the Example card, and its name is nowhere in the evidence.
      expect(detail.examples.map((line) => line.name), candidate.symbol).toEqual(fromExamples.map((source) => source.name));
      const evidenceWords = detail.evidence.map((line) => `${line.name} ${line.second ?? ''}`).join(' | ');
      for (const source of fromExamples) {
        if (!disclosed.some((real) => real.name === source.name)) expect(evidenceWords, `${candidate.symbol}: ${source.name}`).not.toContain(source.name);
      }
      // What the research does name is still there.
      const backing = detail.evidence.find((line) => line.name === 'Disclosed backing')!.second!;
      for (const source of disclosed) expect(backing, `${candidate.symbol}: ${source.name}`).toContain(source.name);
      if (disclosed.length === 0) expect(backing, candidate.symbol).toBe('None on record');
    }
  });

  it('marks every row of the example smart-money file, so none can pass as research', () => {
    for (const item of SMART_MONEY) {
      const candidate = buildLifecycleCandidates({}).find((entry) => entry.symbol === item.ticker.toUpperCase());
      if (!candidate) continue;
      const source = candidate.backing.sources.find((entry) => entry.name === item.backerName && entry.detail === item.catalyst);
      if (source) expect(source.example, item.ticker).toBe(true);
    }
  });

  it('says so under a stage that only an example backer supports, and nowhere else', () => {
    const candidates = buildLifecycleCandidates({});
    const real = (candidate: (typeof candidates)[number]) => candidate.backing.sources.some((source) => !source.example && (source.kind === 'government' || source.kind === 'big-tech'));
    const onExample = candidates.filter((candidate) => candidate.stage === 'funded' && !real(candidate));
    expect(onExample.length).toBeGreaterThan(0);
    for (const candidate of candidates) {
      const stage = buildSmallCapDetail(candidate.symbol, [])!.evidence.find((line) => line.name === 'Stage')!;
      expect(stage.second, candidate.symbol).toBe(onExample.includes(candidate) ? STAGE_ON_EXAMPLE : undefined);
    }
  });

  it('draws no Example card for a name the example rows do not touch', () => {
    const plain = buildLifecycleCandidates({}).find((candidate) => !candidate.backing.sources.some((source) => source.example))!;
    render(<SmallCapName detail={buildSmallCapDetail(plain.symbol, [])!} />);
    expect(screen.queryByRole('region', { name: /^Backing/ })).toBeNull();
    expect(document.querySelector('[data-mark="example"]')).toBeNull();
  });

  it('is a page only for a small company in the research', async () => {
    vi.mocked(getDashboardData).mockResolvedValue({ ...demoDashboardData, mode: 'solo' });
    await expect(SmallCapNamePage({ params: Promise.resolve({ symbol: 'NVDA' }) })).rejects.toThrow('NEXT_NOT_FOUND');
    render(await SmallCapNamePage({ params: Promise.resolve({ symbol: 'powl' }) }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('POWL');
  });
});

describe('/supply-chain?theme=', () => {
  it('opens on the theme a link names, and on the first theme otherwise', () => {
    // The head names the theme under "Who supplies whom"; its thesis is behind How it works.
    const sub = () => screen.getByRole('heading', { level: 1 }).nextElementSibling?.textContent;
    render(<SupplyChainGraph initialSlug="power-grid" />);
    expect(sub()).toBe(plainThemeName(getTheme('power-grid')!.name));
    cleanup();
    render(<SupplyChainGraph initialSlug="no-such-theme" />);
    expect(sub()).toBe(plainThemeName(getThemes()[0].name));
  });
});

describe('what a company does comes from its own research words', () => {
  it('keeps VOYG on the defence payloads step, and says what it does in its own words rather than its first node', () => {
    const voyg = THEME_COMPANIES.find((company) => company.symbol === 'VOYG')!;
    expect(voyg.nodes).toEqual(['space-defence-payloads']);
    expect(voyg.whatItDoes).toBe('Commercial space station (Starlab) and defence technology');
    expect(voyg.whyItMatters).toContain('Starlab');
    const row = buildSmallCapsView([]).rows.find((entry) => entry.symbol === 'VOYG');
    expect(row?.sub).toBe(voyg.whatItDoes);
  });

  it('falls back to the value-chain step where a company has no words of its own', () => {
    const rklb = THEME_COMPANIES.find((company) => company.symbol === 'RKLB')!;
    expect(rklb.whatItDoes).toBeUndefined();
  });
});
