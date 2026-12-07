// @vitest-environment jsdom
/** The four judged lines: facts for a reader, the instruction only where a direct call is allowed. */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectCallsProvider } from '@/components/DirectCalls';
import { EducationCarousel } from '@/components/education/EducationCarousel';
import { HoldingSetupSlide } from '@/components/HoldingSetupSlide';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(cleanup);

const slide = (actionState: 'do_not_add' | 'hold', direct: boolean) => {
  const signal = { ...demoDashboardData.signals[0], actionState };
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
    expect(slide('do_not_add', true)).toContain('Do not add');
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
    expect(lesson(true)).toContain('Trimming into strength');
  });
});
