// @vitest-environment jsdom
/**
 * Message times drawn as account-schedule.html (17 Dec): a Morning card and an Evening card (a time and
 * the seven days), the Quiet hours switch, From and Until, then Save. Layout only: the same controls
 * save the same values, and a failed save says so in the kit's red notice with Try again.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SchedulePicker } from '@/components/account/SchedulePicker';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

beforeEach(() => installMemoryStorage());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const flat = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ');

describe('Message times layout', () => {
  it('names the page and draws a card for each time with its own days', async () => {
    render(<SchedulePicker />);
    expect(screen.getByRole('heading', { level: 1, name: 'Message times' })).toBeTruthy();
    // The way back to Account is the one arrow on the title's row.
    expect(screen.getAllByRole('link', { name: 'Back' })).toHaveLength(1);
    const morning = (await screen.findByRole('heading', { name: 'Morning' })).closest('section') as HTMLElement;
    const evening = screen.getByRole('heading', { name: 'Evening' }).closest('section') as HTMLElement;
    expect(within(morning).getByLabelText('Morning').tagName).toBe('SELECT');
    expect(within(morning).getAllByRole('button')).toHaveLength(7);
    expect(within(evening).getAllByRole('button')).toHaveLength(7);
    // Solo sends nothing, so there is no "Not sending yet" tag to add.
    expect(screen.queryByText('Not sending yet')).toBeNull();
  });

  it('turns quiet hours on and off with one switch, and shows From and Until only while on', async () => {
    render(<SchedulePicker />);
    const quiet = await screen.findByRole('switch', { name: 'Quiet hours' });
    const on = quiet.getAttribute('aria-checked') === 'true';
    expect(Boolean(screen.queryByLabelText('From'))).toBe(on);
    fireEvent.click(quiet);
    expect(screen.getByRole('switch', { name: 'Quiet hours' }).getAttribute('aria-checked')).toBe(String(!on));
    expect(Boolean(screen.queryByLabelText('Until'))).toBe(!on);
  });

  // Lyra-comms, 17 Dec: name the saved Until time, not "morning". The line that scheduled summaries still
  // arrive is for an account only (see SchedulePicker.test.tsx); Solo sends nothing.
  it('says alerts wait until the saved Until time, and in Solo does not claim summaries arrive', async () => {
    render(<SchedulePicker />);
    const quiet = await screen.findByRole('switch', { name: 'Quiet hours' });
    if (quiet.getAttribute('aria-checked') !== 'true') fireEvent.click(quiet);
    fireEvent.change(screen.getByLabelText('Until'), { target: { value: '06:30' } });
    expect(screen.getByText('Alerts wait until 6:30am')).toBeTruthy();
    expect(screen.queryByText(/until morning/)).toBeNull();
    // Solo sends nothing, so it cannot say summaries still arrive.
    expect(screen.queryByText(/Scheduled summaries still arrive/)).toBeNull();
  });

  it('keeps Why Saturday behind a link in the muted line, which names the time zone', async () => {
    render(<SchedulePicker />);
    const zone = await screen.findByTestId('schedule-zone');
    expect(flat(zone)).toMatch(/^[A-Z][A-Za-z ]+ time\. Why Saturday\?$/);
    expect(screen.queryByText(/Friday's US session/)).toBeNull();
    fireEvent.click(within(zone).getByRole('button', { name: 'Why Saturday?' }));
    expect(screen.getByText(/Friday's US session is reported/)).toBeTruthy();
  });

  it('says Not saved in a red notice and turns Save into Try again when this browser will not keep it', async () => {
    render(<SchedulePicker />);
    await screen.findByLabelText('Morning');
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const alert = await screen.findByRole('alert');
    expect(flat(alert)).toContain('Not saved');
    expect(flat(alert)).toContain('This browser would not keep your choices. Nothing was saved.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('');
  });
});
