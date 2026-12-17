// @vitest-environment jsdom
/** Each finding card says its day, and an earlier one says it was replaced. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { findingFromEvent } from '@/lib/findings/from-events';
import { FindingCard } from '../FindingCard';

afterEach(cleanup);

const base = findingFromEvent({ id: 'e1', type: 'signal_alert', title: 'WDAY strong setup', body: 'b', symbol: 'WDAY', created_at: '2026-12-10T02:00:00Z', payload: { signal_score: 77 } });

describe('a finding card', () => {
  it('says the day it was found', () => {
    render(<FindingCard finding={base} onOpen={() => {}} />);
    expect(screen.getByText('Found 10 Dec')).toBeTruthy();
  });

  it('says an earlier finding was replaced, and when', () => {
    render(<FindingCard finding={{ ...base, replacedOn: '2026-12-14T02:00:00Z' }} onOpen={() => {}} />);
    expect(screen.getByText('Earlier finding, from 10 Dec; replaced 14 Dec')).toBeTruthy();
  });

  it('adds the times when the earlier finding and its replacement fall on one day', () => {
    // 20:53 and 21:54 UTC on 14 Dec are 7:53am and 8:54am on 15 Dec in Sydney.
    render(<FindingCard finding={{ ...base, createdAt: '2026-12-14T20:53:00Z', replacedOn: '2026-12-14T21:54:00Z' }} onOpen={() => {}} />);
    expect(screen.getByText('Earlier finding, from 7:53am on 15 Dec; replaced 8:54am')).toBeTruthy();
  });

  it('shows no day on an example', () => {
    render(<FindingCard finding={base} onOpen={() => {}} sample />);
    expect(screen.queryByText(/Found/)).toBeNull();
  });
});
