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

  it('shows no day on an example', () => {
    render(<FindingCard finding={base} onOpen={() => {}} sample />);
    expect(screen.queryByText(/Found/)).toBeNull();
  });
});
