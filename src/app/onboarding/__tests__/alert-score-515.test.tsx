// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AlertPreferencePanel } from '@/components/onboarding/AlertPreferencePanel';
import { DEFAULT_ALERTS } from '@/lib/onboarding';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));
vi.mock('@/lib/native/platform', () => ({ useIsNativeShell: () => false }));
afterEach(cleanup);

it('keeps invalid score drafts visible without writing them, and accepts either endpoint', () => {
  const onChange = vi.fn();
  const alerts = { ...DEFAULT_ALERTS, pushEnabled: false, minSignalScore: 75 };
  render(<AlertPreferencePanel alerts={alerts} onChange={onChange} onNext={vi.fn()} />);
  const input = screen.getByLabelText('Minimum signal score') as HTMLInputElement;
  const next = screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement;
  expect(input.inputMode).toBe('numeric');

  for (const draft of ['', '101', '-1', '25.5', 'abc']) {
    fireEvent.change(input, { target: { value: draft } });
    fireEvent.blur(input);
    expect(input.value).toBe(draft);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
    expect(next.disabled).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  }

  for (const score of [0, 100]) {
    fireEvent.change(input, { target: { value: String(score) } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenLastCalledWith({ ...alerts, minSignalScore: score });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(next.disabled).toBe(false);
  }
});
