// @vitest-environment jsdom
/**
 * Row 437, the two parts the live check found still open:
 *  - V4-072: the alert preview said "score crossed 80", which no real alert says. It now copies the
 *    scanner's own wording for a new strong setup.
 *  - V4-073: signed out, the schedule showed two working 49-option dropdowns. It now says to sign in
 *    first, switches every control off, and offers a short list of hours.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SchedulePicker } from '@/components/account/SchedulePicker';
import { PushNotificationSetup } from '@/components/notifications/PushNotificationSetup';
import { SLOT_CHOICES, slotChoices } from '@/lib/preferences/schedule-settings';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/account/schedule' }));

const signedOut = async () => new Response(JSON.stringify({ ok: false, error: 'Sign in' }), { status: 401 });
const optionsOf = (label: string) => [...(screen.getByLabelText(label) as HTMLSelectElement).options].map((option) => option.textContent);

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the alert preview (V4-072)', () => {
  it('reads as a real strong-setup alert, not "score crossed 80"', async () => {
    vi.stubGlobal('fetch', signedOut);
    render(<PushNotificationSetup />);
    fireEvent.click(await screen.findByRole('button', { name: 'How alerts work' }));
    fireEvent.click(screen.getByText('Preview a sample alert'));
    const preview = screen.getByText('Sample alert').parentElement as HTMLElement;
    const text = preview.textContent ?? '';
    expect(text).not.toMatch(/crossed 80/i);
    expect(text).toContain('NVDA strong setup');
    expect(text).toContain('New strong setup.');
    expect(text).toContain('Score 78/100 (+6)');
    // 78 is a strong setup by the levels the same page names (75 and above).
    expect(document.body.textContent).toContain('75 and above is a strong one');
  });

  it('copies wording the scanner still uses', () => {
    const worker = (file: string) => readFileSync(join(process.cwd(), 'workers/stock_scanner', file), 'utf8');
    expect(worker('alert_engine.py')).toContain('"strong_setup", "telegram", "New strong setup."');
    const main = worker('main.py');
    expect(main).toContain(`title=f"{decision.symbol} {decision.alert_type.replace('_', ' ')}"`);
    for (const part of ['head = f"Score {signal.signal_score:.0f}/100"', 'f"RSI {float(rsi):.0f}"', 'f"MACD hist {float(macd_hist):+.2f}"', 'f"vol {float(vol):.1f}x"']) {
      expect(main).toContain(part);
    }
  });
});

describe('the schedule, signed out (V4-073)', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    vi.stubGlobal('fetch', signedOut);
  });

  it('says to sign in first, with a way to do it', async () => {
    render(<SchedulePicker />);
    const notice = await screen.findByTestId('schedule-signed-out');
    expect(notice.textContent!.replace(/\s+/g, ' ')).toContain('Sign in to choose when Lyra writes to you.');
    expect(within(notice).getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
    const morning = screen.getByLabelText('Morning');
    expect(notice.compareDocumentPosition(morning) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The notice says it once; the line above Save does not say it again.
    expect(screen.getAllByText(/Nothing (on this page )?is saved while you are signed out/)).toHaveLength(1);
    // Nor does it say where a save goes: nothing is saved.
    expect(screen.queryByText(/Saved on this device only|Kept with your account/)).toBeNull();
    // A guest is sent nothing, so the page does not say summaries still arrive.
    expect(screen.queryByText(/Scheduled summaries still arrive/)).toBeNull();
  });

  it('switches every control off, the save button included', async () => {
    const { container } = render(<SchedulePicker />);
    await screen.findByTestId('schedule-signed-out');
    const controls = [...container.querySelectorAll('button, input, select')] as HTMLElement[];
    expect(controls.length).toBeGreaterThan(15);
    expect(controls.filter((control) => !control.matches(':disabled')).map((control) => control.textContent || control.getAttribute('aria-label'))).toEqual([]);
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).matches(':disabled')).toBe(true);
  });

  it('offers a short list of hours, not 49 options', async () => {
    render(<SchedulePicker />);
    await screen.findByTestId('schedule-signed-out');
    expect(optionsOf('Morning')).toEqual(['Off', '6:00am', '7:00am', '8:00am', '9:00am', '10:00am']);
    expect(optionsOf('Evening')).toEqual(['Off', '5:00pm', '6:00pm', '7:00pm', '8:00pm', '9:00pm', '10:00pm']);
  });
});

describe('the schedule in Solo (V4-073)', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
  });

  it('states that Solo saves device preferences without sending messages', async () => {
    render(<SchedulePicker />);
    expect(await screen.findByLabelText('Morning')).toBeTruthy();
    expect(screen.queryByTestId('schedule-signed-out')).toBeNull();
    expect(screen.getByText('Solo does not send messages. You can save these preferences on this device.')).toBeTruthy();
    expect(screen.queryByText(/kept for an account/i)).toBeNull();
    expect(screen.getByText('Saved on this device only.')).toBeTruthy();
    expect((screen.getByLabelText('Morning') as HTMLSelectElement).matches(':disabled')).toBe(false);
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).matches(':disabled')).toBe(false);
  });

  it('keeps a time saved earlier that is not on the short list, in order', async () => {
    window.localStorage.setItem('lyra.preferences.v1', JSON.stringify({ schedule: { morning: '06:30', evening: '21:00' } }));
    render(<SchedulePicker />);
    await screen.findByLabelText('Morning');
    expect(optionsOf('Morning')).toEqual(['Off', '6:00am', '6:30am', '7:00am', '8:00am', '9:00am', '10:00am']);
    expect((screen.getByLabelText('Morning') as HTMLSelectElement).value).toBe('06:30');
  });
});

describe('slotChoices', () => {
  it('holds both default times, and adds a saved time only once', () => {
    expect(SLOT_CHOICES.morning).toContain('09:00');
    expect(SLOT_CHOICES.evening).toContain('21:00');
    expect(slotChoices('evening', '21:00')).toEqual([...SLOT_CHOICES.evening]);
    expect(slotChoices('evening', '23:30').at(-1)).toBe('23:30');
    expect(slotChoices('morning', null)).toEqual([...SLOT_CHOICES.morning]);
  });
});
