// @vitest-environment jsdom
/**
 * Board row 566. Under the big figure on the "Your capital" card the gain used to read
 * "+$1,447.14 (+120.6%) invested": the figure is a gain, and "invested" beside it said it was the
 * amount put in. Board row 350: an idle Chart / Setup / Intel tab label was the colour at 55%, which
 * is 2.3:1 on the white panel in light.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import { GoalCockpit } from '@/components/GoalCockpit';
import { PanelCarousel } from '@/components/PanelCarousel';
import { computeGoalProgress } from '@/lib/goal';

afterEach(cleanup);

describe('the gain under the capital figure', () => {
  const card = (equity: number) => render(<GoalCockpit goal={computeGoalProgress({ equity, investedBasis: 1200, currency: 'USD' })} actions={[]} canSetTarget={false} />);

  it('calls a positive figure a gain and says what was put in', () => {
    card(2647.14);
    const line = screen.getByText(/\+US\$1,447\.14 \(\+120\.6%\) gain/);
    expect(line.textContent).not.toContain('invested');
    expect(screen.getByText(/^Up 120\.6% on the US\$1,200\.00 you put in\./)).toBeTruthy();
    expect(document.body.textContent).not.toContain('on invested capital');
  });

  it('calls a negative figure a loss', () => {
    card(900);
    expect(screen.getByText(/-US\$300\.00 \(-25\.0%\) loss/)).toBeTruthy();
    expect(screen.getByText(/^Down 25\.0% on the US\$1,200\.00 you put in\./)).toBeTruthy();
  });

  // What portfolio-totals.test.ts "keeps its minus sign" protected, now that the hint says "Down":
  // the figure beside it still carries the minus sign, and nothing on a losing card reads as a gain.
  it('on a losing book the figure keeps its minus sign and the word loss, and nothing says + or gain', () => {
    const { container } = render(<GoalCockpit goal={computeGoalProgress({ equity: 1388.1, investedBasis: 5000, cashAvailable: 0, currency: 'USD' })} actions={[]} canSetTarget={false} />);
    expect(screen.getByText(/-US\$3,611\.90 \(-72\.2%\) loss/)).toBeTruthy();
    expect(screen.getByText(/^Down 72\.2% on the US\$5,000\.00 you put in\./)).toBeTruthy();
    const words = container.textContent ?? '';
    expect(words).not.toContain('+');
    expect(words).not.toMatch(/\bgain\b/i);
    expect(words).not.toMatch(/\bUp \d/);
  });

  it('uses the same one-decimal return as Home and Portfolio for a converted book', () => {
    const { container } = render(<GoalCockpit goal={computeGoalProgress({ equity: 4313.10, investedBasis: 3600, currency: 'USD' })} actions={[]} canSetTarget={false} />);
    expect(container.textContent).toContain('+US$713.10 (+19.8%) gain');
    expect(container.textContent).toContain('Up 19.8% on the US$3,600.00 you put in.');
    expect(container.textContent).not.toContain('19.81%');
  });
});

describe('an idle panel tab in light (row 350)', () => {
  it('carries the full colour in both themes, not a faded one', () => {
    render(
      <PanelCarousel
        slides={[
          { key: 'chart', label: 'Chart', node: <p>chart</p>, color: 'blue' },
          { key: 'setup', label: 'Setup', node: <p>setup</p>, color: 'amber' },
          { key: 'intel', label: 'Intel', node: <p>intel</p>, color: 'green' },
        ]}
      />,
    );
    const setup = screen.getByRole('button', { name: 'Setup' });
    const intel = screen.getByRole('button', { name: 'Intel' });
    expect(setup.getAttribute('aria-pressed')).toBe('false');
    // jsdom computes no colours; the measured contrast is tests/e2e/panel-tabs-light.e2e.ts.
    expect(setup.classList.contains('text-accent')).toBe(true);
    expect(setup.classList.contains('text-accent/55')).toBe(false);
    expect(intel.classList.contains('text-positive')).toBe(true);
    expect(intel.classList.contains('text-positive/55')).toBe(false);
    // The active tab is still told apart without colour strength: its own fill and border.
    const chart = screen.getByRole('button', { name: 'Chart' });
    expect(chart.getAttribute('aria-pressed')).toBe('true');
    expect(chart.classList.contains('bg-blue-tint')).toBe(true);
  });
});
