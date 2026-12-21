// @vitest-environment jsdom
/** Audit V4-137/138 (row 456, partial): the Solo badge says what Solo means on a tap; the feedback form has real labels and phone-sized fields. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => false,
  createSupabaseBrowserClient: () => null,
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import { AlertStatusBadge } from '@/components/AlertStatusBadge';
import { FeedbackWidget } from '@/components/FeedbackWidget';

afterEach(cleanup);

describe('Solo badge', () => {
  it('tap shows what Solo means, a second tap or an outside tap hides it', () => {
    render(<AlertStatusBadge />);
    expect(document.querySelector('[data-solo-note]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /solo/i }));
    expect(document.querySelector('[data-solo-note]')!.textContent).toMatch(/saved on this device/i);
    expect(document.querySelector('[data-solo-note]')!.textContent).toMatch(/no alerts/i);
    fireEvent.click(screen.getByRole('button', { name: /solo/i }));
    expect(document.querySelector('[data-solo-note]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /solo/i }));
    fireEvent.click(document.querySelector('span.fixed.inset-0')!);
    expect(document.querySelector('[data-solo-note]')).toBeNull();
  });
});

describe('Feedback form', () => {
  it('labels the message and email fields, types the email, keeps fields 16px on a phone, and has no trading bot box', () => {
    render(<FeedbackWidget open onClose={() => {}} />);
    const message = screen.getByLabelText('What should change?') as HTMLTextAreaElement;
    const email = screen.getByLabelText(/email, only if you want a reply/i) as HTMLInputElement;
    expect(message.tagName).toBe('TEXTAREA');
    expect(email.type).toBe('email');
    expect(message.className).toMatch(/text-body/); // the kit's 16px
    expect(email.className).toMatch(/text-body/);
    expect(email.className).toMatch(/min-h-11|h-11|h-\[4[4-9]px\]/);
    // The trading bot tick box asked for interest in a practice account that already exists, so it went (Lyra-comms, 17 Dec).
    expect(screen.queryByText(/trading bot/i)).toBeNull();
  });
});
