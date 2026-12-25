// @vitest-environment jsdom
/**
 * The setup screens #1212 did not cover keep the floor: nothing under 12px, every button and box 44px
 * on a phone and with touch, and never under 28px with a mouse on a laptop. Looks only: what each
 * screen asks, shows and saves is unchanged.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

import { MarketUniverseSelector } from '@/components/onboarding/MarketUniverseSelector';
import { InterestChecklist } from '@/components/preferences/InterestChecklist';
import { PortfolioBuilderTable } from '@/components/onboarding/PortfolioBuilderTable';
import { SetupSummaryCard } from '@/components/onboarding/SetupSummaryCard';
import { TickerLookupInput } from '@/components/onboarding/TickerLookupInput';
import { AddToHomeScreenStep } from '@/components/onboarding/AddToHomeScreenStep';
import { CapitalContextForm } from '@/components/onboarding/CapitalContextForm';
import { DemoCarryoverConfirm } from '@/components/onboarding/DemoCarryoverConfirm';
import { OnboardingShell } from '@/components/onboarding/OnboardingShell';
import { SetupCompleteBeat } from '@/components/activation/SetupCompleteBeat';
import { LyraIdle } from '@/components/onboarding/LyraIdle';

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"symbols":[]}')));
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const UNDER_FLOOR = /\btext-\[(8|9|10|11)(\.5)?px\]|\btext-2xs\b/;
const under = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>('[class]'))
    .filter((el) => UNDER_FLOOR.test(String(el.getAttribute('class'))))
    .map((el) => el.textContent);
/**
 * A control passes when it is 44px with no width prefix (a phone, and touch), and any laptop
 * override keeps it at 28px or more. Flex-stretched or label-wrapped boxes say so in the test.
 */
const BASE_44 = /(^|\s)(min-h-11|h-11|min-h-\[(4[4-9]|[5-9]\d)px\]|h-\[(4[4-9]|[5-9]\d)px\])(\s|$)/;
const LAPTOP_UNDER_28 = /(^|\s)(md|lg):(min-h|h)-(0|[1-6]|\[(\d|1\d|2[0-7])px\])(\s|$)/;
const shortControls = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>('button, a[href], input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), select'))
    .filter((el) => el.tabIndex >= 0 && el.getAttribute('role') !== 'switch')
    .filter((el) => {
      const c = String(el.getAttribute('class'));
      return !BASE_44.test(c) || LAPTOP_UNDER_28.test(c);
    })
    .map((el) => el.getAttribute('aria-label') ?? el.textContent);
const floor = (root: ParentNode) => ({ under: under(root), short: shortControls(root) });
const CLEAR = { under: [], short: [] };

describe('setup screens', () => {
  it('Market universe', () => {
    const { container } = render(<MarketUniverseSelector selection={{} as never} onChange={() => {}} onNext={() => {}} />);
    expect(floor(container)).toEqual(CLEAR);
  });

  it('Company sizes (the checkboxes sit inside 44px labels)', () => {
    const { container } = render(<InterestChecklist value={[]} onChange={() => {}} />);
    for (const box of Array.from(container.querySelectorAll('input[type="checkbox"]'))) {
      expect(box.closest('label')?.className).toMatch(/min-h-\[44px\]|min-h-11/);
    }
    expect(floor(container)).toEqual(CLEAR);
  });

  it('Holdings: 44px boxes and remove button on a phone, 28px with a mouse on a laptop', () => {
    const { container } = render(<PortfolioBuilderTable portfolio={[{ symbol: 'NVDA', averageBuyPrice: 100 }]} onChange={() => {}} onNext={() => {}} />);
    const remove = screen.getByRole('button', { name: 'Remove NVDA' });
    expect(remove.className.split(' ')).toEqual(expect.arrayContaining(['h-11', 'w-11', 'md:h-7', 'md:[@media(pointer:coarse)]:h-11']));
    for (const box of [screen.getByLabelText('Shares of NVDA'), screen.getByLabelText('Average buy price of NVDA')]) {
      expect(box.className.split(' ')).toEqual(expect.arrayContaining(['h-11', 'md:h-7', 'md:[@media(pointer:coarse)]:h-11']));
    }
    expect(floor(container)).toEqual(CLEAR);
  });

  it('Setup summary', () => {
    const { container } = render(<SetupSummaryCard state={{ watchlist: [], portfolio: [] } as never} onFinish={() => {}} />);
    expect(floor(container)).toEqual(CLEAR);
  });

  it('Ticker lookup, with its suggestions open', async () => {
    const { container } = render(<TickerLookupInput onAdd={() => {}} />);
    const box = screen.getByLabelText('Ticker or company name');
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'NV' } });
    await waitFor(() => expect(container.querySelectorAll('div.absolute button').length).toBeGreaterThan(0));
    expect(floor(container)).toEqual(CLEAR);
  });

  it('Add to Home Screen', () => {
    const { container } = render(<AddToHomeScreenStep onDone={() => {}} />);
    expect(floor(container)).toEqual(CLEAR);
  });

  it('Capital: its laptop-sized boxes stay at 32px with a mouse', () => {
    const { container } = render(<CapitalContextForm capital={{} as never} onChange={() => {}} onNext={() => {}} />);
    expect(floor(container)).toEqual(CLEAR);
  });

  it('Keep what you tried', () => {
    const { container } = render(
      <DemoCarryoverConfirm state={{ watchlist: [{ symbol: 'NVDA' }], portfolio: [{ symbol: 'AAPL' }] } as never} saving={false} error={null} onSave={() => {}} onReview={() => {}} />,
    );
    expect(floor(container)).toEqual(CLEAR);
  });

  it('The last step of setup promises only what Data and privacy does', () => {
    const { container, getByText } = render(
      <DemoCarryoverConfirm state={{ watchlist: [], portfolio: [] } as never} saving={false} error={null} onSave={() => {}} onReview={() => {}} />,
    );
    expect(getByText('Private to you.')).toBeTruthy();
    expect(container.textContent).not.toMatch(/never sold/i);
  });

  it('The setup frame, the finish beat and the idle mark', () => {
    const shell = render(
      <OnboardingShell currentStep={2} stepNumber={1} totalSteps={7} totalKnown={false} canGoBack onBack={() => {}}>
        <p>Step</p>
      </OnboardingShell>,
    );
    expect(floor(shell.container)).toEqual(CLEAR);
    shell.unmount();
    vi.useFakeTimers();
    const beat = render(<SetupCompleteBeat holdMs={60_000} />);
    expect(under(beat.container)).toEqual([]);
    beat.unmount();
    act(() => vi.runOnlyPendingTimers());
    vi.useRealTimers();
    const idle = render(<LyraIdle caption="Waiting" />);
    expect(under(idle.container)).toEqual([]);
  });
});
