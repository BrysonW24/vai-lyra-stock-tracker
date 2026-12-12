// @vitest-environment jsdom
/** The four judged lines: facts for a reader, the instruction only where a direct call is allowed. */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectCallsProvider } from '@/components/DirectCalls';
import { EducationCarousel } from '@/components/education/EducationCarousel';
import { HoldingSetupSlide } from '@/components/HoldingSetupSlide';
import { buildDailyBrief } from '@/lib/daily-brief';
import { demoDashboardData } from '@/lib/demo-data';
import type { MarketContextSnapshot } from '@/lib/market-context';

afterEach(cleanup);

const slide = (actionState: 'buy_review' | 'do_not_add' | 'hold', direct: boolean) => {
  const state = {
    buy_review: { status: 'strong_setup' as const, score: 84, scoreDelta: 9 },
    do_not_add: { status: 'weakening' as const, score: 42, scoreDelta: -12 },
    hold: { status: 'no_signal' as const, score: 35, scoreDelta: 1 },
  }[actionState];
  const signal = { ...demoDashboardData.signals[0], actionState, ...state };
  const props = { signal, holding: demoDashboardData.portfolio[0] };
  return render(
    <DirectCallsProvider value={direct}>
      <HoldingSetupSlide {...props} />
    </DirectCallsProvider>,
  ).container.textContent;
};

describe('the holding slide', () => {
  it('states what was measured', () => {
    expect(slide('do_not_add', false)).toContain('Weakening');
    cleanup();
    expect(slide('hold', false)).toContain('No signal');
  });

  it('says what to do only where allowed', () => {
    const direct = slide('do_not_add', true);
    expect(direct).toContain('Do not add');
    expect(direct).toContain('RSI');
    expect(direct).toContain('This is a view on your own rule, not personal advice.');
    expect(direct).toContain('scanner marked this weakening at 42/100, with a -12 point change');
    cleanup();
    const held = slide('hold', true);
    expect(held).toContain('This is a view on your own rule, not personal advice.');
    expect(held).toContain('scanner marked this no signal at 35/100, with a +1 point change');
    cleanup();
    const buy = slide('buy_review', true);
    expect(buy).toContain('Buy · review');
    expect(buy).toContain('scanner marked this strong setup at 84/100, with a +9 point change');
    cleanup();
    const plain = slide('do_not_add', false);
    expect(plain).not.toContain('This is a view on your own rule, not personal advice.');
    expect(plain).not.toContain('Why this label:');
  });

  it('is facts with no provider at all', () => {
    const signal = { ...demoDashboardData.signals[0], actionState: 'do_not_add' as const };
    const { container } = render(<HoldingSetupSlide signal={signal} holding={demoDashboardData.portfolio[0]} />);
    expect(container.textContent).not.toContain('Do not add');
  });
});

describe('the profit-taking lesson', () => {
  const lesson = (direct: boolean) => {
    const view = render(
      <DirectCallsProvider value={direct}>
        <EducationCarousel />
      </DirectCallsProvider>,
    );
    for (let slideNo = 1; slideNo <= 20; slideNo++) {
      if (view.container.textContent?.includes('Taking profit: have a plan')) break;
      fireEvent.click(view.getByLabelText(`Go to slide ${slideNo + 1}`));
    }
    return view.container.textContent;
  };

  it('describes rather than instructs unless allowed', () => {
    const plain = lesson(false);
    expect(plain).toContain('Selling part of a position turns the gain');
    expect(plain).not.toContain('Trimming into strength');
    cleanup();
    const direct = lesson(true);
    expect(direct).toContain('Example rule - Trimming a position');
    expect(direct).toContain('a gain reaches a level chosen in advance');
    expect(direct).toContain('This lesson does not assess your holdings.');
  });
});

describe('the daily brief risk line', () => {
  const [first, second] = demoDashboardData.portfolio;
  const data = {
    ...demoDashboardData,
    portfolio: [
      { ...first, riskState: 'invalidated' as const },
      { ...second, riskState: 'overextended' as const },
    ],
  };
  const line = (direct?: boolean) =>
    buildDailyBrief(data, { source: 'unavailable' } as MarketContextSnapshot, direct).lines.find((l) => l.label === 'Risk watch')?.text;

  it('states each name with its own state, and nothing to do', () => {
    expect(line()).toBe(`${first.symbol} flagged invalidated, ${second.symbol} flagged overextended.`);
  });

  it('adds the step only where a direct call is allowed', () => {
    expect(line(true)).toContain('review exposure before adding');
  });
});
