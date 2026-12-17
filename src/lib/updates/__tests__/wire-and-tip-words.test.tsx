// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { signalChangeLabel, changeInterval } from '@/lib/updates/signal-change-words';
import { buildLiveWire } from '@/lib/feed';
import { LiveWire } from '@/components/LiveWire';
import { CATEGORY_LABEL } from '@/components/Insight';

afterEach(cleanup);

/** Row 432 (V4-056, V4-058): a wire row never says "rising" beside "no signal", and no chip says ADVICE. */
describe('wire score rows', () => {
  it('say where the score went, over which interval, and where that leaves the name', () => {
    expect(signalChangeLabel({ score: 55, scoreDelta: 42, status: 'no_signal', scoredOn: 'daily' })).toBe(
      'score rose to 55 since the previous trading day - not yet a setup',
    );
    expect(signalChangeLabel({ score: 40, scoreDelta: -37, status: 'invalidated', scoredOn: undefined })).toBe(
      'score fell to 40 since the last scan - the setup has broken down',
    );
    expect(signalChangeLabel({ score: 64, scoreDelta: 8, status: 'watchlist_setup', scoredOn: 'daily' })).toContain('now a watchlist setup');
  });

  it('never pair a rise with "no signal" or a fall with "rising"', () => {
    const rise = signalChangeLabel({ score: 30, scoreDelta: 12, status: 'no_signal', scoredOn: 'daily' }) ?? '';
    const fall = signalChangeLabel({ score: 30, scoreDelta: -12, status: 'no_signal', scoredOn: 'daily' }) ?? '';
    expect(rise).not.toMatch(/no signal|no setup/);
    expect(fall).not.toMatch(/ris|rose/);
  });

  it('leave out sample rows, no change, and a change the earlier score could not have had', () => {
    expect(signalChangeLabel({ score: 55, scoreDelta: 10, status: 'no_signal', scoredOn: 'daily', sample: true })).toBeNull();
    expect(signalChangeLabel({ score: 55, scoreDelta: 0, status: 'no_signal', scoredOn: 'daily' })).toBeNull();
    expect(signalChangeLabel({ score: 20, scoreDelta: 42, status: 'no_signal', scoredOn: 'daily' })).toBeNull();
  });

  it('name the interval from the read basis', () => {
    expect(changeInterval({ scoredOn: 'daily' })).toBe('since the previous trading day');
    expect(changeInterval({ scoredOn: 'hourly' })).toBe('since the last scan');
  });

  it('link each ticker on the wire to its page', () => {
    const items = buildLiveWire(
      [{ symbol: 'MU', change: 42, label: 'score rose to 55 since the previous trading day - not yet a setup', status: 'improving', at: '2026-12-10T21:00:00Z' }],
      [],
      [],
      false,
      false,
      false,
      false,
    );
    render(<LiveWire items={items} intelligenceIsSample={false} hasLiveSignalChanges />);
    const row = screen.getByRole('button', { name: /^MU score rose to 55/ });
    expect(row.textContent).toContain('score rose to 55 since the previous trading day - not yet a setup (+42)');
    fireEvent.click(row);
    expect(screen.getByRole('link', { name: 'Open MU' }).getAttribute('href')).toBe('/tickers/MU');
  });
});

describe('tip card chips', () => {
  it('never say advice', () => {
    for (const label of Object.values(CATEGORY_LABEL)) expect(label).not.toMatch(/advice/i);
    expect(CATEGORY_LABEL.advice).toBe('Tip');
  });
});
