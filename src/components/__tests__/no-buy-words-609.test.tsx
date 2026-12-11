// @vitest-environment jsdom
/** Row 609 (V9-S039, check 8): no buy prompt outside recommendation mode, on the ticker chip and the home slide. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ActionStateChip } from '@/components/ActionStateChip';
import { DirectCallsProvider } from '@/components/DirectCalls';
import { HoldingSetupSlide } from '@/components/HoldingSetupSlide';
import { demoDashboardData } from '@/lib/demo-data';
import { stateLabel } from '@/lib/portfolio-actions';
import type { ActionState } from '@/types/scanner';

afterEach(cleanup);

const BUY = /\bbuy\b/i;
const chip = (state: ActionState, direct?: boolean) =>
  render(
    direct === undefined ? <ActionStateChip actionState={state} /> : (
      <DirectCallsProvider value={direct}>
        <ActionStateChip actionState={state} />
      </DirectCallsProvider>
    ),
  ).container.textContent ?? '';

describe('the action chip on the ticker page', () => {
  it('reads as a measurement when recommendation mode is off', () => {
    expect(chip('buy_review', false)).toBe('setup open');
    cleanup();
    expect(chip('do_not_add', false)).toBe('weakening');
    cleanup();
    expect(chip('hold', false)).toBe('no signal');
  });

  it('is off with no provider at all', () => {
    expect(chip('buy_review')).not.toMatch(BUY);
  });

  it('keeps the review words when recommendation mode is on', () => {
    expect(chip('buy_review', true)).toBe('buy review');
    cleanup();
    expect(chip('do_not_add', true)).toBe('do not add');
  });

  it('never says buy for any state when the mode is off', () => {
    const states: ActionState[] = ['buy_review', 'watch', 'hold', 'do_not_add', 'trim_review', 'sell_review', 'invalidated'];
    for (const state of states) expect(stateLabel(state)).not.toMatch(BUY);
  });
});

describe('the holding slide on home', () => {
  const slide = (direct: boolean) =>
    render(
      <DirectCallsProvider value={direct}>
        <HoldingSetupSlide signal={{ ...demoDashboardData.signals[0], actionState: 'buy_review' }} holding={demoDashboardData.portfolio[0]} />
      </DirectCallsProvider>,
    ).container.textContent ?? '';

  it('says the setup is open when the mode is off', () => {
    const text = slide(false);
    expect(text).toContain('Setup open');
    expect(text).not.toMatch(BUY);
  });

  it('keeps Buy · review when the mode is on', () => {
    expect(slide(true)).toContain('Buy · review');
  });
});
