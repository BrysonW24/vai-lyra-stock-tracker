// @vitest-environment jsdom
/** The two pictures of Plan a trade (mockups/desk-plan-check-v3b.html): a plan on one price line, and a share on a track. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PlanLine, RangeBar } from '@/components/ScreenKitPlan';

afterEach(cleanup);

const price = (value: number) => ({ price: value, text: `$${value.toFixed(2)}` });
const line = () => screen.getByRole('img');
const left = (selector: string) => line().querySelector<HTMLElement>(selector)?.style.left;
const width = (selector: string) => line().querySelector<HTMLElement>(selector)?.style.width;
const words = () => Array.from(line().querySelectorAll('span.absolute.whitespace-nowrap'), (part) => part.textContent);

describe('PlanLine', () => {
  it('places each price where it falls between the stop and the target', () => {
    render(<PlanLine buy={price(182.4)} stop={price(170)} target={price(208)} costs={{ price: 182.72, text: 'Costs covered: $182.72' }} loss="-$124.00" gain="+$256.00" label="The plan" />);
    // $12.40 of the $38 between the two ends.
    expect(left('[data-plan-dot="buy"]')).toBe('32.6%');
    expect(width('[data-plan-side="loss"]')).toBe('32.6%');
    expect(width('[data-plan-side="gain"]')).toBe('67.4%');
    expect(line().querySelector('[data-plan-side="loss"]')?.textContent).toBe('-$124.00');
    expect(line().querySelector('[data-plan-side="gain"]')?.textContent).toBe('+$256.00');
    expect(left('[data-plan-costs]')).toBe('33.5%');
    expect(words()).toEqual(['Stop$170.00', 'Buy$182.40', 'Target$208.00']);
    expect(line().querySelector('[data-plan-key="costs"]')?.textContent).toBe('Costs covered: $182.72');
    expect(line().getAttribute('aria-label')).toBe('The plan');
  });

  it('moves a figure under the picture when its side is too narrow to hold it', () => {
    render(<PlanLine buy={price(100)} stop={price(98)} target={price(120)} loss="-$40.00" gain="+$400.00" label="The plan" />);
    expect(line().querySelector('[data-plan-side="loss"]')?.textContent).toBe('');
    expect(line().querySelector('[data-plan-key="loss"]')?.textContent).toBe('-$40.00 at the stop');
    expect(line().querySelector('[data-plan-side="gain"]')?.textContent).toBe('+$400.00');
    expect(line().querySelector('[data-plan-key="gain"]')).toBeNull();
  });

  it('with only a stop, runs as far past the buy as the stop is before it and shades the loss alone', () => {
    render(<PlanLine buy={price(100)} stop={price(90)} loss="-$100.00" label="The plan" />);
    expect(left('[data-plan-dot="buy"]')).toBe('50%');
    expect(line().querySelector('[data-plan-side="gain"]')).toBeNull();
    expect(line().querySelector('[data-plan-dot="target"]')).toBeNull();
    expect(words()).toEqual(['Stop$90.00', 'Buy$100.00']);
  });

  it('with only a target, shades the gain alone', () => {
    render(<PlanLine buy={price(100)} target={price(130)} gain="+$300.00" label="The plan" />);
    expect(left('[data-plan-dot="buy"]')).toBe('50%');
    expect(line().querySelector('[data-plan-side="loss"]')).toBeNull();
    expect(line().querySelector('[data-plan-side="gain"]')?.textContent).toBe('+$300.00');
  });

  it('with neither, holds the buy in the middle of a plain line', () => {
    render(<PlanLine buy={price(100)} label="The plan" />);
    expect(left('[data-plan-dot="buy"]')).toBe('50%');
    expect(line().querySelector('[data-plan-side="none"]')).toBeTruthy();
    expect(words()).toEqual(['Buy$100.00']);
  });

  it('does not draw a stop at or above the buy, or a target at or under it', () => {
    render(<PlanLine buy={price(100)} stop={price(105)} target={price(100)} loss="-$1.00" gain="+$1.00" label="The plan" />);
    expect(line().querySelector('[data-plan-dot="stop"]')).toBeNull();
    expect(line().querySelector('[data-plan-dot="target"]')).toBeNull();
    expect(line().textContent).not.toContain('$1.00');
  });

  it('keeps the costs tick on the line when costs outrun the target', () => {
    render(<PlanLine buy={price(100)} stop={price(95)} target={price(101)} costs={{ price: 104, text: 'Costs covered: $104.00' }} label="The plan" />);
    expect(left('[data-plan-costs]')).toBe('100%');
  });

  it('draws nothing without a buy price', () => {
    const { container } = render(<PlanLine buy={{ price: Number.NaN, text: '-' }} stop={price(90)} label="The plan" />);
    expect(container.firstChild).toBeNull();
  });
});

describe('RangeBar', () => {
  const fills = () => Array.from(screen.getByRole('img').querySelectorAll<HTMLElement>('[data-range-fill]'), (fill) => [fill.dataset.rangeFill, fill.style.left, fill.style.width]);
  const key = () => Array.from(screen.getByRole('img').querySelectorAll('p span.inline-flex'), (part) => part.textContent);

  it('lays the fills end to end and marks the limit', () => {
    render(<RangeBar fills={[{ name: 'Held', share: 0.365, tone: 'quiet' }, { name: 'This trade', share: 0.455, tone: 'accent' }]} mark={{ at: 0.5, name: 'Limit 10%' }} label="NVDA in your account" />);
    expect(fills()).toEqual([['Held', '0%', '36.5%'], ['This trade', '36.5%', '45.5%']]);
    expect(screen.getByRole('img').querySelector<HTMLElement>('[data-range-mark]')?.style.left).toBe('50%');
    expect(key()).toEqual(['Held', 'This trade', 'Limit 10%']);
  });

  it('names only the mark when there is one fill', () => {
    render(<RangeBar fills={[{ name: 'Held', share: 0, tone: 'quiet' }, { name: 'This trade', share: 0.455, tone: 'accent' }]} mark={{ at: 0.5, name: 'Limit 10%' }} label="NVDA in your account" />);
    expect(fills()).toEqual([['This trade', '0%', '45.5%']]);
    expect(key()).toEqual(['Limit 10%']);
  });

  it('stops at the end of the track', () => {
    render(<RangeBar fills={[{ name: 'Held', share: 0.8, tone: 'quiet' }, { name: 'This trade', share: 0.6, tone: 'accent' }]} mark={{ at: 0.5, name: 'Limit 10%' }} label="NVDA in your account" />);
    expect(fills()).toEqual([['Held', '0%', '80%'], ['This trade', '80%', '20%']]);
  });

  it('with nothing known, draws the empty track with no mark and no key', () => {
    render(<RangeBar fills={[]} mark={{ at: 0.5, name: 'Limit 10%' }} label="NVDA in your account: not known" />);
    expect(fills()).toEqual([]);
    expect(screen.getByRole('img').querySelector('[data-range-mark]')).toBeNull();
    expect(screen.getByRole('img').querySelector('p')).toBeNull();
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('NVDA in your account: not known');
  });
});
