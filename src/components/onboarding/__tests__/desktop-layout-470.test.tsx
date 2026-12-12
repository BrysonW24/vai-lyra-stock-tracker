// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OnboardingShell } from '@/components/onboarding/OnboardingShell';
import { InterestChecklist } from '@/components/preferences/InterestChecklist';

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
  window.scrollTo = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('keeps the desktop form track stable when a step has no visual', () => {
  const props = { currentStep: 3, stepNumber: 2, totalSteps: 7, canGoBack: true, onBack: () => {} };
  const withVisual = render(
    <OnboardingShell {...props} visual={<div>Example names</div>}>
      <p>Question</p>
    </OnboardingShell>,
  );
  const withVisualLayout = withVisual.container.querySelector('main > div')?.className;
  expect(withVisualLayout).toContain('max-w-6xl');
  expect(withVisualLayout).toContain('lg:grid-cols-[1.05fr_0.95fr]');
  withVisual.unmount();

  const withoutVisual = render(
    <OnboardingShell {...props} currentStep={2}>
      <p>Question</p>
    </OnboardingShell>,
  );
  expect(withoutVisual.container.querySelector('main > div')?.className).toBe(withVisualLayout);
});

it('makes every company size card the click target', () => {
  const { container } = render(<InterestChecklist value={[]} onChange={() => {}} />);
  const cards = container.querySelectorAll('label');
  expect(cards.length).toBe(5);
  for (const card of cards) {
    expect(card.className).toContain('min-h-[44px]');
    expect(card.querySelector('input[type="checkbox"]')?.className).toContain('h-4 w-4');
  }
});
