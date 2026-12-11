// @vitest-environment jsdom
/**
 * Row 583, the menu and setup buttons (moved to this lane from Lyra-ux-ui). A button that waits
 * on the reader says what in words tied to it, stays in the tab order (aria-disabled, not
 * disabled) and does nothing until then, as in #581:
 * - setup: Back on the first step;
 * - the bar editor: Reset while the bar is the default, and Remove when only the minimum is left.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Activity, Home, Radar } from 'lucide-react';
import { NavCustomizer, type NavCustomizerBucket, type NavCustomizerItem } from '@/components/NavCustomizer';
import { OnboardingShell } from '@/components/onboarding/OnboardingShell';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => '/onboarding', useSearchParams: () => new URLSearchParams() }));

beforeEach(() => {
  // The setup shell measures its header; jsdom has no ResizeObserver.
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function expectWaiting(button: HTMLElement, reason: RegExp) {
  expect(button.matches(':disabled')).toBe(false);
  expect(button.getAttribute('aria-disabled')).toBe('true');
  const why = screen.getByText(reason);
  expect(why.id).toBeTruthy();
  expect(button.getAttribute('aria-describedby')).toBe(why.id);
  button.focus();
  expect(document.activeElement).toBe(button);
}

const ITEMS: NavCustomizerItem[] = [
  { href: '/', label: 'Home', short: 'Home', icon: Home, bucket: 'core' },
  { href: '/radar', label: 'Radar', short: 'Radar', icon: Radar, bucket: 'core' },
  { href: '/portfolio', label: 'Portfolio', short: 'Book', icon: Activity, bucket: 'core' },
];
const BUCKETS: NavCustomizerBucket[] = [{ id: 'core', label: 'Core', color: 'var(--lyra-accent)' }];

describe('setup Back on the first step (row 583)', () => {
  it('says there is nowhere to go back to, and does nothing', () => {
    const onBack = vi.fn();
    render(
      <OnboardingShell currentStep={1} stepNumber={1} totalSteps={9} canGoBack={false} onBack={onBack}>
        <p>Question</p>
      </OnboardingShell>,
    );
    const back = screen.getByText('Back', { selector: 'button' });
    expectWaiting(back, /This is the first step/);
    fireEvent.click(back);
    expect(onBack).not.toHaveBeenCalled();
  });

  it('drops the reason once there is a step to go back to', () => {
    render(
      <OnboardingShell currentStep={2} stepNumber={2} totalSteps={9} canGoBack onBack={() => {}}>
        <p>Question</p>
      </OnboardingShell>,
    );
    expect(screen.getByText('Back', { selector: 'button' }).getAttribute('aria-disabled')).toBe('false');
    expect(screen.queryByText(/This is the first step/)).toBeNull();
  });
});

describe('the bar editor says why Reset and Remove wait (row 583)', () => {
  it('Reset on the default bar', () => {
    const onReset = vi.fn();
    render(<NavCustomizer items={ITEMS} buckets={BUCKETS} value={['/', '/radar', '/portfolio']} min={2} max={5} onChange={() => {}} onReset={onReset} isDefault />);
    const reset = screen.getByRole('button', { name: /Reset/ });
    expectWaiting(reset, /This is the default bar/);
    fireEvent.click(reset);
    expect(onReset).not.toHaveBeenCalled();
  });

  it('Remove when only the minimum is left', () => {
    const onChange = vi.fn();
    render(<NavCustomizer items={ITEMS} buckets={BUCKETS} value={['/', '/radar']} min={2} max={5} onChange={onChange} onReset={() => {}} isDefault={false} />);
    const remove = screen.getByRole('button', { name: 'Remove Home from your bar' });
    expectWaiting(remove, /Keep at least 2 on your bar/);
    fireEvent.click(remove);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Reset/ }).getAttribute('aria-disabled')).toBe('false');
    expect(screen.queryByText(/This is the default bar/)).toBeNull();
  });
});
