// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HoldingPlans } from '@/components/portfolio/HoldingPlans';

const held = [{ symbol: 'NVDA', currency: 'USD' }];

async function writePlan(reason: string) {
  fireEvent.click(await screen.findByRole('button', { name: 'Add plan for NVDA' }));
  fireEvent.change(screen.getByLabelText('Why you own it'), { target: { value: reason } });
  fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
}

function server(get: unknown, put: unknown) {
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => new Response(JSON.stringify(init?.method === 'PUT' ? put : get))));
}

// Node's own `localStorage` global shadows jsdom's and is undefined without a flag.
beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) },
    configurable: true,
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a plan per holding', () => {
  it('keeps a Solo plan on the device, says so, and shows a review date that has arrived', async () => {
    window.localStorage.setItem('lyra.holding.plans', JSON.stringify([{ symbol: 'NVDA', reason: 'chips', level: 90, reviewDate: '2026-12-01' }]));
    render(<HoldingPlans holdings={held} solo todayIso="2026-12-07" />);
    expect(await screen.findByText('Saved on this device only.')).toBeTruthy();
    expect(screen.getByText('Review date: 2026-12-01 - reached')).toBeTruthy();
    expect(screen.getByText(/Your level:/)).toBeTruthy();
  });

  it('falls back to a per-account device copy while the table does not exist', async () => {
    server({ ok: true, account: false, owner: 'u1', plans: [] }, { ok: true, account: false, owner: 'u1' });
    render(<HoldingPlans holdings={held} solo={false} todayIso="2026-12-07" />);
    await writePlan('data centre demand');
    expect(await screen.findByText('data centre demand')).toBeTruthy();
    expect(screen.getByText('Saved on this device only.')).toBeTruthy();
    expect(window.localStorage.getItem('lyra.holding.plans:u1')).toContain('data centre demand');
    expect(window.localStorage.getItem('lyra.holding.plans')).toBeNull();
  });

  it('does not show a plan as saved when the save failed', async () => {
    server({ ok: true, account: true, owner: 'u1', plans: [] }, { ok: false, error: 'Could not save your plan. Try again.' });
    render(<HoldingPlans holdings={held} solo={false} todayIso="2026-12-07" />);
    await writePlan('kept in the box');
    expect(await screen.findByText('Could not save your plan. Try again.')).toBeTruthy();
    expect((screen.getByLabelText('Why you own it') as HTMLTextAreaElement).value).toBe('kept in the box');
    expect(window.localStorage.getItem('lyra.holding.plans:u1')).toBeNull();
  });

  it('offers no editing when the saved plans could not be read, so none is overwritten', async () => {
    server({ ok: false, owner: 'u1' }, {});
    render(<HoldingPlans holdings={held} solo={false} todayIso="2026-12-07" />);
    expect(await screen.findByText('Could not load your saved plans. Reload to try again.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add plan for NVDA' })).toBeNull();
  });

  it('says why a level of -5 was not saved, and keeps the plan open (V5-057)', async () => {
    render(<HoldingPlans holdings={held} solo todayIso="2026-12-07" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add plan for NVDA' }));
    fireEvent.change(screen.getByLabelText('Your level (price)'), { target: { value: '-5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    expect(await screen.findByText('Level must be more than 0. Leave it empty for no level.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save plan' }).className).toContain('min-h-[44px]');
    expect(window.localStorage.getItem('lyra.holding.plans')).toBeNull();
  });
});
