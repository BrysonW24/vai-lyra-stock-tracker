// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OperatorProfileForm } from '@/components/onboarding/OperatorProfileForm';
import { StrategyPicker } from '@/components/onboarding/StrategyPicker';
import { GettingStartedBanner } from '@/components/GettingStartedBanner';
import { ProductTour } from '@/components/ProductTour';
import { getStrategyList } from '@/lib/strategy';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false }));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('row 499 tablet onboarding', () => {
  it('keeps every profile and strategy answer at least 44px through the tablet width', () => {
    const profile = render(<OperatorProfileForm profile={{ tradedBefore: 'yes' } as never} onChange={() => {}} onNext={() => {}} />);
    const profileAnswers = profile.container.querySelectorAll('button[aria-pressed]');
    expect(profileAnswers.length).toBeGreaterThan(20);
    for (const button of profileAnswers) {
      const classes = button.className.split(' ');
      // 44px below 1024px and on touch at any width; 28px with a mouse on a wide screen.
      expect(classes, button.textContent ?? '').toEqual(expect.arrayContaining(['min-h-7', 'max-lg:min-h-11', '[@media(pointer:coarse)]:min-h-11']));
    }
    profile.unmount();
    const strategy = render(<StrategyPicker value={{ strategyId: getStrategyList()[0].id, overrides: {} }} onChange={() => {}} />);
    const strategyAnswers = strategy.container.querySelectorAll('button[aria-pressed]');
    expect(strategyAnswers.length).toBeGreaterThan(10);
    for (const button of strategyAnswers) {
      // 44px at every width since the onboarding floor pass (it was 44px below 1024px only).
      expect(button.className.split(' '), button.textContent ?? '').toContain('min-h-11');
    }
  });

  it('has the setup row in place under the quick tour, so closing the tour moves nothing', () => {
    render(<><ProductTour /><GettingStartedBanner /></>);
    expect(screen.getByRole('dialog')).toBeTruthy();
    const row = screen.getByText('Finish setting up').closest('summary');
    expect(row?.className).toContain('min-h-11');
    fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Finish setting up').closest('summary')).toBe(row);
  });
});
