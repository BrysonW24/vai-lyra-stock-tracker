// @vitest-environment jsdom
/**
 * The last scattered small print and short taps: the economy report and its verdict chip, the price
 * chart, a figure's source note, the AI-written label, the Simple/Full switch, the all-columns button
 * and the Model Lab's picker. Nothing under 12px, and every button and link at least 44px, at every
 * width (no longer only below a breakpoint). Looks only: what each one says and does is unchanged.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

import { EconomyReport } from '@/components/economy/EconomyReport';
import { VerdictChip } from '@/components/economy/VerdictChip';
import { TradingViewChart } from '@/components/TradingViewChart';
import { FigureSource } from '@/components/FigureSource';
import { AiGeneratedLabel } from '@/components/AiGeneratedLabel';
import { ViewModeToggle } from '@/components/simple/ViewModeToggle';
import { AllColumnsButton } from '@/components/tables/fit';
import { LabSelect } from '@/components/models/lab/LabSelect';
import { JUNE_2026 } from '@/lib/economy/__tests__/fixtures';
import { readEconomy } from '@/lib/economy/read';

afterEach(cleanup);

const UNDER_FLOOR = /\btext-\[(8|9|10|11)(\.5)?px\]|\btext-2xs\b/;
/** A size that applies only from or below a breakpoint is not a floor. */
const ONLY_SOME_WIDTHS = /(^|\s)(max-sm|max-md|md:max-lg|sm|md|lg):(min-h-0|min-h-11|text-xs)(\s|$)|(^|\s)(min-)?h-(7|8)(\s|$)/;
const under = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>('[class]'))
    .filter((el) => UNDER_FLOOR.test(String(el.getAttribute('class'))))
    .map((el) => el.textContent);
const shortControls = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>('button, a[href]'))
    .filter((el) => {
      const c = String(el.getAttribute('class'));
      return ONLY_SOME_WIDTHS.test(c) || !/(^|\s)(min-h-11|h-11|min-h-\[44px\])(\s|$)/.test(c);
    })
    .map((el) => el.getAttribute('aria-label') ?? el.textContent);

describe('the economy report', () => {
  it('draws its figures, sources and verdicts at 12px or more; source-list release links 28px with a mouse, every other outside link 44px at every width', () => {
    // From 1280 a figure opens in the right panel; under it, as its own page with the same detail.
    window.matchMedia = ((query: string) => ({ matches: query.includes('min-width: 1280px'), media: query, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined })) as unknown as typeof window.matchMedia;
    render(<EconomyReport read={readEconomy(JUNE_2026)} today="2026-12-15" />);
    // The sources list and the verdict sit in a figure's detail, which the panel draws outside the report.
    fireEvent.click(screen.getByRole('link', { name: /^Inflation / }));
    const container = document.body;
    for (const summary of Array.from(container.querySelectorAll('summary'))) fireEvent.click(summary);
    const links = Array.from(container.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]'));
    // The compact release links in the sources list (shrink-0, ink-2) were 28px with a mouse before, so
    // they keep that on a laptop and are 44px on a phone and with touch.
    const compact = links.filter((link) => link.className.split(' ').includes('shrink-0'));
    expect(compact.length).toBeGreaterThan(0);
    for (const link of compact) {
      expect(link.className.split(' ')).toEqual(expect.arrayContaining(['min-h-11', 'md:min-h-7', 'md:[@media(pointer:coarse)]:min-h-11']));
    }
    // The other outside links (the RBA PDF, each indicator's release, the statistics sites) were always
    // 44px at every width, and stay so.
    const others = links.filter((link) => !compact.includes(link));
    expect(others.length).toBeGreaterThan(0);
    for (const link of others) {
      expect(link.className.split(' ')).toContain('min-h-11');
      expect(link.className).not.toMatch(/(^|\s)md:min-h-/);
    }
    expect(under(container)).toEqual([]);
  });

  it('draws a verdict chip at 12px', () => {
    const { container } = render(<VerdictChip verdict="mixed" />);
    expect(under(container)).toEqual([]);
    expect(container.textContent).toBeTruthy();
  });
});

describe('the price chart', () => {
  it('draws its heading, interval buttons and source line at 12px or more, with 44px buttons', () => {
    for (const compact of [true, false]) {
      const { container } = render(<TradingViewChart symbol="AAPL" exchange="NASDAQ" compact={compact} />);
      expect(container.textContent).toMatch(/delayed/);
      expect(under(container)).toEqual([]);
      expect(shortControls(container)).toEqual([]);
      cleanup();
    }
  });
});

describe('the small labels', () => {
  it('a figure source note opens at 12px', () => {
    const { container } = render(<FigureSource id="A01" label="the price" asOf={new Date().toISOString()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Where the price comes from' }));
    expect(screen.getByRole('note').textContent).toContain('Source.');
    expect(under(container)).toEqual([]);
  });

  it('the AI-written label is 12px', () => {
    const { container } = render(<AiGeneratedLabel />);
    expect(under(container)).toEqual([]);
  });
});

describe('the controls', () => {
  it('Simple and Full are 44px at every width, in the header and on Appearance', () => {
    for (const pictures of [false, true]) {
      const { container } = render(<ViewModeToggle mode="simple" pictures={pictures} />);
      expect(container.querySelectorAll('button, a[href]').length).toBeGreaterThan(0);
      expect(under(container)).toEqual([]);
      expect(shortControls(container)).toEqual([]);
      cleanup();
    }
  });

  it('the all-columns button (laptop only) is 32px with a mouse and 44px on touch', () => {
    render(<AllColumnsButton all={false} hidden={3} onChange={() => {}} />);
    const button = screen.getByRole('button', { name: 'Show 3 more columns' });
    expect(button.className.split(' ')).toEqual(expect.arrayContaining(['hidden', 'md:flex', 'h-8', '[@media(pointer:coarse)]:h-11']));
  });

  it('the Model Lab picker and its badge are 12px or more, with a 44px box', () => {
    const { container } = render(
      <LabSelect
        compact
        value="a"
        ariaLabel="Sort candidates"
        options={[
          { value: 'a', label: 'Score', badge: { text: 'Live', tone: 'live' } },
          { value: 'b', label: 'Name' },
        ]}
        onChange={() => {}}
      />,
    );
    expect(under(container)).toEqual([]);
    expect(shortControls(container)).toEqual([]);
  });
});
