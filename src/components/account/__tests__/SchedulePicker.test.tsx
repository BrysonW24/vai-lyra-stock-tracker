// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SchedulePicker } from '../SchedulePicker';

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
    },
    configurable: true,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe('the schedule screen in Solo', () => {
  it('promises no send, saves on the device, and drops the saved line when something changes', async () => {
    render(<SchedulePicker />);
    expect(screen.getByText(/Solo does not send messages/)).toBeTruthy();
    await screen.findByLabelText('Morning');
    fireEvent.change(screen.getByLabelText('Morning'), { target: { value: '06:30' } });
    const [morningSaturday, eveningSaturday] = screen.getAllByRole('button', { name: 'Saturday' });
    expect([morningSaturday.getAttribute('aria-pressed'), eveningSaturday.getAttribute('aria-pressed')]).toEqual(['true', 'false']);
    expect(screen.getByText(/when Friday's US session is reported/)).toBeTruthy();
    fireEvent.click(eveningSaturday);
    fireEvent.click(screen.getByRole('button', { name: 'Save schedule' }));
    expect(await screen.findByText('Saved on this device only.', { selector: '[role="status"]' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Morning'), { target: { value: '' } });
    expect(screen.getByRole('status').textContent).toBe('');
  });
});

describe('the day buttons on a phone', () => {
  it('sit four across, so each of the seven days is at least 44px wide and high', async () => {
    render(<SchedulePicker />);
    const saturdays = await screen.findAllByRole('button', { name: 'Saturday' });
    for (const saturday of saturdays) {
      const classes = (saturday.parentElement?.getAttribute('class') ?? '').split(/\s+/);
      // Seven across in a 272px box (a 320px phone) is 35px a day; four across is 65px.
      expect(classes).toEqual(expect.arrayContaining(['grid-cols-4', 'sm:grid-cols-7']));
      expect(classes).not.toContain('grid-cols-7');
      expect(saturday.parentElement?.querySelectorAll('button')).toHaveLength(7);
      expect(saturday.getAttribute('class')).toContain('min-h-[44px]');
    }
  });
});

