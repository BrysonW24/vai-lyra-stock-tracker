// @vitest-environment jsdom
/**
 * Row 605: the second batch of small controls from the walk. Each reaches 44px on touch: the help
 * rings are 44px buttons everywhere with the ring drawn inside (the margin gives the space back); the
 * Ask Lyra chevron, the Insight switch, the comparison remove chips and the plan checkbox labels take
 * TAP (44px on a coarse pointer). The 1x1 control on /holdings and /portfolio is the CSV input, fixed
 * in row 597.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TAP } from '@/lib/tap';
import { DualLauncher } from '@/components/DualLauncher';
import { Insight } from '@/components/Insight';
import { PrimeSetupsHelp } from '@/components/PrimeSetupsHelp';
import { HelpDrawer } from '@/components/education/HelpDrawer';
import { Explain } from '@/components/emerging-winner/EmergingWinnerView';
import { ComparisonLab } from '@/components/comparison/ComparisonLab';
import { TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('@/components/chat/ChatWidget', () => ({ ChatWidget: () => null }));
vi.mock('@/components/FeedbackWidget', () => ({ FeedbackWidget: () => null }));

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

const classesOf = (el: Element | null | undefined) => (el?.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
const hasAll = (el: Element | null | undefined, set: string) => expect(classesOf(el)).toEqual(expect.arrayContaining(set.split(' ')));
const byLabel = (label: string) => document.querySelectorAll(`[aria-label="${label}"]`);

describe('help rings are 44px buttons, the ring drawn inside (row 605)', () => {
  it('radar and catalyst help: 44px button, 19px ring, margin given back', () => {
    render(<PrimeSetupsHelp />);
    for (const name of ['How the 4/4 confirmation works']) {
      const button = screen.getByRole('button', { name });
      hasAll(button, 'h-11 w-11 -m-[12.625px]');
      expect(classesOf(button)).not.toContain('border');
      hasAll(button.firstElementChild, 'h-5 w-5 rounded-full border');
    }
  });

  it('the themes and supply-chain help drawer: 44px everywhere, not only on a phone', () => {
    render(<HelpDrawer title="How themes work" terms={[]} />);
    const button = screen.getByRole('button', { name: 'How themes work' });
    hasAll(button, 'h-11 w-11 -m-[12.625px]');
    expect(classesOf(button).filter((c) => c.startsWith('max-md:h-') || c.startsWith('max-md:w-'))).toEqual([]);
    hasAll(button.firstElementChild, 'h-5 w-5 rounded-full border');
  });

  it('the Emerging Winner explain dot: 44px button, 15px dot', () => {
    render(<Explain label="Data completeness">Most fields are present.</Explain>);
    const button = screen.getByRole('button', { name: 'What does this mean?' });
    hasAll(button, 'h-11 w-11 -m-[14.5px]');
    hasAll(button.firstElementChild, 'h-4 w-4 rounded-full');
  });
});

describe('the rest reach 44px on touch', () => {
  it('the Ask Lyra chevron on every console page', () => {
    render(<DualLauncher />);
    hasAll(byLabel('Switch action')[0], '[@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:min-w-11');
  });

  it('the /intelligence insight switch, both forms', () => {
    render(<Insight />);
    const switches = [...byLabel('Switch insight view')];
    expect(switches.length).toBeGreaterThan(0);
    for (const button of switches) hasAll(button, TAP);
    fireEvent.click(switches[0]);
    for (const button of byLabel('Switch insight view')) hasAll(button, TAP);
  });

  it('the /comparison remove chips', () => {
    // The page chooses nothing for a reader with no holdings, so this one holds two names.
    window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify(demoDashboardData.signals.slice(0, 2).map((s) => ({ symbol: s.symbol, quantity: 1, averageBuyPrice: 10 }))));
    const { container } = render(<ComparisonLab data={demoDashboardData} />);
    const chips = [...container.querySelectorAll('button[title="Remove"]')];
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) hasAll(chip, TAP);
  });

  it('the /plan option switches', () => {
    const symbols: PlanSymbolContext[] = [{ symbol: 'NVDA', name: 'Nvidia', close: 200, status: 'strong_setup', outcome: null }];
    render(<TradePlanCard symbols={symbols} defaultAccountSize={10000} baseCurrency="USD" defaultMaxPositionPct={20} crossCurrencyDefault={false} hasCapitalOnFile />);
    fireEvent.click(screen.getByRole('button', { name: /^Your limits/ }));
    // As drawn, the options are switches: each one 44px tall and 46px wide on any screen.
    const switches = screen.getAllByRole('switch');
    expect(switches.map((toggle) => toggle.getAttribute('aria-label'))).toEqual(['Whole shares only', 'Count currency cost']);
    for (const toggle of switches) hasAll(toggle, 'h-11 w-[46px]');
  });
});
