// @vitest-environment jsdom
/**
 * Row 436 (V4-068, V4-069). On Solo /account the Device lock spoke of a "sign-in PIN" that does not
 * exist, and the red "Clear local data" sat one button along from "Download a copy". The lock now
 * names one PIN, and the clear has a panel of its own.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountSettings } from '@/components/AccountSettings';
import { DOWNLOAD_COPY_LABEL } from '@/components/account/ClearLocalDataSheet';
import { CLEAR_LOCAL_LABEL } from '@/lib/account';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 200 }))));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const panelOf = (element: HTMLElement) => element.closest('section') as HTMLElement;

describe('Solo account screens (row 436)', () => {
  it('describes the device lock without a second, sign-in PIN', () => {
    render(<AccountSettings section="advanced" />);
    const lock = panelOf(screen.getByText('Device lock'));
    expect(lock.textContent).not.toMatch(/sign-in PIN/i);
    // The row is the name and its state; the sheet it opens says what the lock covers.
    fireEvent.click(screen.getByRole('button', { name: 'Device lock' }));
    const sheet = screen.getByRole('dialog', { name: 'Device lock' });
    expect(sheet.textContent).not.toMatch(/sign-in PIN/i);
    expect(sheet.textContent).toContain('Locks this browser only.');
  });

  it('keeps "Clear local data" in its own panel, away from "Download a copy"', () => {
    render(<AccountSettings section="data" />);
    const download = screen.getByRole('button', { name: DOWNLOAD_COPY_LABEL });
    const clear = screen.getByRole('button', { name: CLEAR_LOCAL_LABEL });
    expect(panelOf(clear)).not.toBe(panelOf(download));
    expect(panelOf(clear).textContent).toContain('Clear this device');
    // account-data.html: the row says where the book lives; the warning to copy it first is in the sheet it
    // opens (account-data-layout.test.tsx holds that).
    expect(panelOf(clear).textContent).toContain('This browser is the only place your Solo book lives');
    // The copy comes first on the page, the clear after it.
    expect(download.compareDocumentPosition(clear) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
