// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoadingWatchdog, LOADING_PATIENCE_MS } from '@/components/LoadingWatchdog';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('LoadingWatchdog', () => {
  it('shows nothing at first, then offers a reload once the wait is too long', () => {
    vi.useFakeTimers();
    render(<LoadingWatchdog />);
    expect(screen.queryByText('Reload')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(LOADING_PATIENCE_MS + 1);
    });
    expect(screen.getByText('Reload')).toBeTruthy();
    expect(screen.getByText(/Taking longer than usual/)).toBeTruthy();
  });
});
