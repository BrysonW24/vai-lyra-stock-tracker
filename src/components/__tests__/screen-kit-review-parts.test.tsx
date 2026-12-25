// @vitest-environment jsdom
/** The kit's parts from the design reviews of 25 Dec 2026. How they measure is the browser's to say: tests/e2e/chart-sheet.e2e.ts. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NewsTag } from '@/components/ScreenKit';
import { RiskCard } from '@/components/ScreenKitCards';
import { StepStrip } from '@/components/ScreenKitForms';

afterEach(cleanup);

describe('StepStrip', () => {
  const states = () => [...document.querySelectorAll('[data-step]')].map((step) => step.getAttribute('data-step'));

  it('fills a part a finished step and says how many', () => {
    render(<StepStrip done={2} of={4} label="Steps done" />);
    expect(states()).toEqual(['done', 'done', 'waiting', 'waiting']);
    const strip = screen.getByRole('progressbar', { name: 'Steps done' });
    expect([strip.getAttribute('aria-valuenow'), strip.getAttribute('aria-valuetext')]).toEqual(['2', '2 of 4 steps']);
    expect(screen.getByText('2 of 4 steps')).toBeTruthy();
  });

  it('marks the step a run stopped at, in words as well as red', () => {
    render(<StepStrip done={2} of={4} stopped label="Steps done" />);
    expect(states()).toEqual(['done', 'done', 'stopped', 'waiting']);
    expect(document.querySelector('[data-step="stopped"]')!.className).toContain('bg-negative');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe('Stopped at 3 of 4');
    expect(screen.getByText('Stopped at 3 of 4')).toBeTruthy();
  });

  it('never says a finished run stopped', () => {
    render(<StepStrip done={4} of={4} stopped label="Steps done" />);
    expect(states()).toEqual(['done', 'done', 'done', 'done']);
    expect(screen.getByText('4 of 4 steps')).toBeTruthy();
  });
});

describe('NewsTag', () => {
  it('draws the usual week and this one to one scale, with who counted', () => {
    const { container } = render(<NewsTag count={9} usual={3} from="CISA, Thu 24 Dec" />);
    expect(container.textContent).toBe('News 3x usualCISA, Thu 24 Dec');
    expect(['usual', 'now'].map((bar) => container.querySelector(`[data-bar="${bar}"]`)!.getAttribute('height'))).toEqual(['4', '12']);
  });

  it('rounds down, so the words never say more than the count', () => {
    render(<NewsTag count={11} usual={3} />);
    expect(screen.getByText('News 3x usual')).toBeTruthy();
  });

  it.each([
    ['under three times the usual', 8, 3],
    ['fewer than five stories', 4, 1],
    ['a usual of none', 9, 0],
    ['a week not counted', null, 3],
    ['a usual not known yet', 9, null],
  ])('draws nothing for %s', (_, count, usual) => {
    const { container } = render(<NewsTag count={count} usual={usual} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('RiskCard', () => {
  it('says each fact with where it comes from, three at most', () => {
    render(<RiskCard risks={[1, 2, 3, 4].map((n) => ({ fact: `Fact ${n}`, from: `Source ${n}` }))} />);
    expect(screen.getByRole('region', { name: 'What could go wrong' })).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Fact 1Source 1', 'Fact 2Source 2', 'Fact 3Source 3']);
  });

  it('opens what a fact is about only where there is somewhere to go', () => {
    render(<RiskCard risks={[{ fact: 'EXA reports in 5 days', from: 'You hold it.', href: '/calendar' }, { fact: 'EXB is 26% of your money', from: 'Your own limit is 20%.' }]} />);
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/calendar']);
  });

  it('draws nothing with no facts, and never says there is no risk', () => {
    const { container } = render(<RiskCard risks={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
