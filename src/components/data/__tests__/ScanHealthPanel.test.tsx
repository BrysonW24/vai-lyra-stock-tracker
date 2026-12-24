// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { ScanHealth } from '@/app/api/health/scanner';
import { ScanHealthPanel } from '../ScanHealthPanel';

afterEach(cleanup);

const unknown: ScanHealth = {
  scope: 'US_1h', checkedAt: '2026-12-22T02:50:00Z', status: 'missing',
  completedAt: null, expectedBarAt: null, barAt: null, enabled: null, verifiedScores: null,
};

describe('Stored data US scanner panel', () => {
  it('separates job and bar times while limiting the coverage claim to US scores', () => {
    render(<ScanHealthPanel scan={{ ...unknown, status: 'current', completedAt: '2026-12-22T02:27:58Z',
      barAt: '2026-12-21T20:30:00Z', enabled: 99, verifiedScores: 99 }} />);
    expect(screen.getByRole('heading', { name: 'US hourly scan · Current' })).toBeTruthy();
    expect(screen.getByText('99 scores checked')).toBeTruthy();
    expect(screen.getByText(/Price bar opened/).querySelector('time')?.dateTime).toBe('2026-12-21T20:30:00Z');
    expect(screen.getByText(/Run finished/).querySelector('time')?.dateTime).toBe('2026-12-22T02:27:58Z');
    expect(screen.getByText(/excludes Australian quotes and annual reports/)).toBeTruthy();
  });

  it('says one score checked for a single name', () => {
    render(<ScanHealthPanel scan={{ ...unknown, status: 'current', completedAt: '2026-12-22T02:27:58Z',
      barAt: '2026-12-21T20:30:00Z', enabled: 1, verifiedScores: 1 }} />);
    expect(screen.getByText('1 score checked')).toBeTruthy();
    cleanup();
  });

  it('says how many names are too new to score, without calling the scan incomplete', () => {
    render(<ScanHealthPanel scan={{ ...unknown, status: 'current', completedAt: '2026-12-22T02:27:58Z',
      barAt: '2026-12-21T20:30:00Z', enabled: 99, verifiedScores: 95, tooNew: 4 }} />);
    expect(screen.getByRole('heading', { name: 'US hourly scan · Current' })).toBeTruthy();
    expect(screen.getByText('95 scores checked')).toBeTruthy();
    expect(screen.queryByText(/ of 95 /)).toBeNull();
    expect(screen.getByText('4 names are priced but too new to score yet.')).toBeTruthy();
    expect(screen.queryByText(/Every enabled US name/)).toBeNull();
    cleanup();
    render(<ScanHealthPanel scan={{ ...unknown, status: 'current', enabled: 99, verifiedScores: 98, tooNew: 1 }} />);
    expect(screen.getByText('1 name is priced but too new to score yet.')).toBeTruthy();
  });

  it.each([
    ['failed', 'Failed'], ['missing', 'Missing'], ['partial', 'Partial'], ['sample', 'Sample'],
    ['stale', 'Stale'], ['delayed', 'Delayed'], ['invalid', 'Unverified'],
  ] as const)('shows %s with no false count or current claim', (status, label) => {
    render(<ScanHealthPanel scan={{ ...unknown, status }} />);
    expect(screen.getByRole('heading', { name: 'US hourly scan · ' + label })).toBeTruthy();
    expect(screen.queryByText(/current|scores checked|0 of 0/i)).toBeNull();
  });
});

it('labels the last shared bar separately from the failed run', () => {
  render(<ScanHealthPanel scan={{ ...unknown, status: 'partial', savedBarAt: '2026-12-21T19:30:00Z' }} />);
  const saved = screen.getByText(/Last shared saved bar opened/);
  expect(saved.querySelector('time')?.dateTime).toBe('2026-12-21T19:30:00Z');
  expect(screen.queryByText(/current|scores checked/i)).toBeNull();
});
