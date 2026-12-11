// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, act } from '@testing-library/react';
import { SceneSlider } from '@/components/activation/SceneSlider';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('SceneSlider', () => {
  it('replaces the real onboarding step immediately when reduced motion is preferred', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    const view = render(<SceneSlider sceneIndex={0}><p>first</p></SceneSlider>);
    view.rerender(<SceneSlider sceneIndex={1}><p>second</p></SceneSlider>);
    expect(screen.queryByText('first')).toBeNull();
    expect(screen.getByText('second')).toBeTruthy();
    expect(view.container.querySelector('[style*="animation"]')).toBeNull();
  });

  it('removes the step just left even when the new step re-renders mid-slide', () => {
    vi.useFakeTimers();
    const view = render(<SceneSlider sceneIndex={0}><p>first</p></SceneSlider>);
    view.rerender(<SceneSlider sceneIndex={1}><p>second</p></SceneSlider>);
    act(() => vi.advanceTimersByTime(100));
    view.rerender(<SceneSlider sceneIndex={1}><p>second, typed into</p></SceneSlider>);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByText('first')).toBeNull();
    expect(screen.getByText('second, typed into')).toBeTruthy();
  });
});
