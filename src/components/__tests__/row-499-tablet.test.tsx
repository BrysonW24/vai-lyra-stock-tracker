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
      expect(button.className, button.textContent ?? '').toContain('max-lg:min-h-[44px]');
    }
    profile.unmount();
    const strategy = render(<StrategyPicker value={{ strategyId: getStrategyList()[0].id, overrides: {} }} onChange={() => {}} />);
    const strategyAnswers = strategy.container.querySelectorAll('button[aria-pressed]');
    expect(strategyAnswers.length).toBeGreaterThan(10);
    for (const button of strategyAnswers) {
      expect(button.className, button.textContent ?? '').toContain('max-lg:min-h-[44px]');
    }
  });

  it('holds the new-here banner until the quick tour closes', async () => {
    render(<><ProductTour /><GettingStartedBanner waitForTour /></>);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.queryByText(/New here\? Let.s get you oriented/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));
    const heading = await screen.findByText(/New here\? Let.s get you oriented/);
    expect(heading.closest('div.flex')?.className).toContain('lg:flex-row');
  });
});
