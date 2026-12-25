// @vitest-environment jsdom
/**
 * The three pictures of Plan a trade (mockups/desk-plan-check-v3b.html): a plan on one price line, a share on
 * a track, and a span of time as dashes. Where the words land on a real phone is the browser's to say:
 * tests/e2e/plan-pictures.e2e.ts.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PlanLine, RangeBar, RangeKey, SpanDashes } from '@/components/ScreenKitPlan';

afterEach(cleanup);

const price = (value: number) => ({ price: value, text: `$${value.toFixed(2)}` });
const piece = () => document.querySelector<HTMLElement>('[data-plan-line]')!;
/** What a screen reader is given: the one image, by its label. Nothing inside it is read. */
const picture = () => screen.getByRole('img');
const left = (selector: string) => piece().querySelector<HTMLElement>(selector)?.style.left;
const width = (selector: string) => piece().querySelector<HTMLElement>(selector)?.style.width;
const words = () => Array.from(piece().querySelectorAll('[data-plan-word]'), (part) => part.textContent);
const keys = () => Array.from(piece().querySelectorAll('[data-plan-key]'), (part) => part.textContent);

describe('PlanLine', () => {
  it('places each price where it falls between the stop and the target', () => {
    render(<PlanLine buy={price(182.4)} stop={price(170)} target={price(208)} costs={{ price: 182.72, text: 'Costs covered: $182.72' }} loss="-$124.00" gain="+$256.00" label="The plan" />);
    // $12.40 of the $38 between the two ends.
    expect(left('[data-plan-dot="buy"]')).toBe('32.6%');
    expect(width('[data-plan-side="loss"]')).toBe('32.6%');
    expect(width('[data-plan-side="gain"]')).toBe('67.4%');
    expect(piece().querySelector('[data-plan-side="loss"]')?.textContent).toBe('-$124.00');
    expect(piece().querySelector('[data-plan-side="gain"]')?.textContent).toBe('+$256.00');
    expect(left('[data-plan-costs]')).toBe('33.5%');
    expect(words()).toEqual(['Stop$170.00', 'Buy$182.40', 'Target$208.00']);
    expect(keys()).toEqual(['Costs covered: $182.72']);
  });

  it('is one image by its label, with the keys as plain text outside it', () => {
    render(<PlanLine buy={price(100)} stop={price(98)} target={price(120)} costs={{ price: 100.4, text: 'Costs covered: $100.40' }} loss="-$40.00" gain="+$400.00" label="Stop $98.00, buy $100.00, target $120.00" />);
    expect(picture().getAttribute('aria-label')).toBe('Stop $98.00, buy $100.00, target $120.00');
    expect(picture().querySelector('[data-plan-dot="buy"]')).toBeTruthy();
    expect(picture().querySelector('[data-plan-word="buy"]')).toBeTruthy();
    for (const key of piece().querySelectorAll('[data-plan-key]')) expect(picture().contains(key)).toBe(false);
    expect(keys()).toEqual(['-$40.00 at the stop', 'Costs covered: $100.40']);
  });

  it('moves a figure under the picture when its side is too narrow to hold it', () => {
    render(<PlanLine buy={price(100)} stop={price(98)} target={price(120)} loss="-$40.00" gain="+$400.00" label="The plan" />);
    expect(piece().querySelector('[data-plan-side="loss"]')?.textContent).toBe('');
    expect(keys()).toEqual(['-$40.00 at the stop']);
    expect(piece().querySelector('[data-plan-side="gain"]')?.textContent).toBe('+$400.00');
  });

  it('asks a wider side of a longer figure', () => {
    // The stop side is 30% of the line: room for "-$124.00", not for "-$12,400.00".
    render(<PlanLine buy={price(100)} stop={price(97)} target={price(107)} loss="-$124.00" label="The plan" />);
    expect(piece().querySelector('[data-plan-side="loss"]')?.textContent).toBe('-$124.00');
    cleanup();
    render(<PlanLine buy={price(100)} stop={price(97)} target={price(107)} loss="-$12,400.00" label="The plan" />);
    expect(piece().querySelector('[data-plan-side="loss"]')?.textContent).toBe('');
    expect(keys()).toEqual(['-$12,400.00 at the stop']);
  });

  it('starts the words under the buy half their width before its dot, behind the words at each end', () => {
    render(<PlanLine buy={price(100)} stop={price(99)} target={price(120)} label="The plan" />);
    // The buy is 4.8% along. Its column cannot start before the stop's words end, and the target's words keep their own column.
    expect(piece().querySelector<HTMLElement>('[data-plan-words]')?.style.gridTemplateColumns).toBe('minmax(max-content, calc(4.8% + -0.8px - 3.5ch)) max-content minmax(max-content, 1fr)');
    expect(Array.from(piece().querySelector('[data-plan-words]')!.children, (part) => part.textContent)).toEqual(['Stop$99.00', 'Buy$100.00', 'Target$120.00']);
  });

  it('with only a stop, runs as far past the buy as the stop is before it and shades the loss alone', () => {
    render(<PlanLine buy={price(100)} stop={price(90)} loss="-$100.00" label="The plan" />);
    expect(left('[data-plan-dot="buy"]')).toBe('50%');
    expect(piece().querySelector('[data-plan-side="gain"]')).toBeNull();
    expect(piece().querySelector('[data-plan-dot="target"]')).toBeNull();
    expect(words()).toEqual(['Stop$90.00', 'Buy$100.00']);
  });

  it('with only a target, shades the gain alone', () => {
    render(<PlanLine buy={price(100)} target={price(130)} gain="+$300.00" label="The plan" />);
    expect(left('[data-plan-dot="buy"]')).toBe('50%');
    expect(piece().querySelector('[data-plan-side="loss"]')).toBeNull();
    expect(piece().querySelector('[data-plan-side="gain"]')?.textContent).toBe('+$300.00');
  });

  it('draws the gain side in green only while the figure is a gain', () => {
    const tones = () => ['[data-plan-side="gain"]', '[data-plan-dot="target"]'].map((part) => /\b(?:bg|text)-(positive|negative)/.exec(piece().querySelector(part)!.className)?.[1]);
    render(<PlanLine buy={price(100)} stop={price(95)} target={price(107)} gain="+$60.00" label="The plan" />);
    expect(tones()).toEqual(['positive', 'positive']);
    cleanup();
    render(<PlanLine buy={price(100)} stop={price(95)} target={price(107)} gain="-$4.00" gainIsLoss label="The plan" />);
    expect(tones()).toEqual(['negative', 'negative']);
    expect(piece().querySelector('[data-plan-side="gain"]')?.textContent).toBe('-$4.00');
    expect(piece().innerHTML).not.toContain('positive');
  });

  it('keeps the loss colour on a gain figure printed under the picture', () => {
    // A target that barely clears the buy: its side is too narrow, so the figure is a key.
    render(<PlanLine buy={price(100)} stop={price(90)} target={price(100.5)} gain="-$4.00" gainIsLoss label="The plan" />);
    const key = piece().querySelector('[data-plan-key="gain"]')!;
    expect(key.textContent).toBe('-$4.00 at the target');
    expect(key.querySelector('[aria-hidden]')?.className).toContain('bg-negative');
    expect(piece().innerHTML).not.toContain('positive');
  });

  it('with neither, holds the buy in the middle of a plain line with the costs tick just past it', () => {
    render(<PlanLine buy={price(100)} costs={{ price: 100.4, text: 'Costs covered: $100.40' }} label="The plan" />);
    expect(left('[data-plan-dot="buy"]')).toBe('50%');
    expect(piece().querySelector('[data-plan-side="none"]')).toBeTruthy();
    expect(left('[data-plan-costs]')).toBe('52%');
    expect(words()).toEqual(['Buy$100.00']);
  });

  it('draws nothing on the wrong side of the buy', () => {
    render(<PlanLine buy={price(100)} stop={price(105)} target={price(100)} loss="-$1.00" gain="+$1.00" label="The plan" />);
    expect(piece().querySelector('[data-plan-dot="stop"]')).toBeNull();
    expect(piece().querySelector('[data-plan-dot="target"]')).toBeNull();
    expect(piece().textContent).not.toContain('$1.00');
  });

  it('treats a price that is not a number as not given', () => {
    render(<PlanLine buy={price(100)} stop={{ price: Number.NaN, text: '-' }} target={{ price: Number.POSITIVE_INFINITY, text: '-' }} costs={{ price: Number.NaN, text: 'Costs covered: -' }} loss="-$1.00" gain="+$1.00" label="The plan" />);
    expect(words()).toEqual(['Buy$100.00']);
    expect(piece().querySelector('[data-plan-costs]')).toBeNull();
    expect(keys()).toEqual([]);
  });

  it('draws no tick for costs past the end of the line, and keeps their key', () => {
    render(<PlanLine buy={price(100)} stop={price(95)} target={price(101)} costs={{ price: 104, text: 'Costs covered: $104.00' }} label="The plan" />);
    expect(piece().querySelector('[data-plan-costs]')).toBeNull();
    expect(keys()).toEqual(['Costs covered: $104.00']);
  });

  it('draws nothing without a buy price', () => {
    const { container } = render(<PlanLine buy={{ price: Number.NaN, text: '-' }} stop={price(90)} label="The plan" />);
    expect(container.firstChild).toBeNull();
  });
});

describe('RangeBar', () => {
  const fills = () => Array.from(screen.getByRole('img').querySelectorAll<HTMLElement>('[data-range-fill]'), (fill) => [fill.dataset.rangeFill, fill.style.left, fill.style.width]);
  const bar = () => document.querySelector<HTMLElement>('[data-range-bar]')!;
  const key = () => Array.from(bar().querySelectorAll('p span.inline-flex'), (part) => part.textContent);

  it('is one image by its label, with the key as plain text outside it', () => {
    render(<RangeBar fills={[{ name: 'Held', share: 0.365, tone: 'quiet' }, { name: 'This trade', share: 0.455, tone: 'accent' }]} mark={{ at: 0.5, name: 'Limit 10%' }} label="NVDA in your account" />);
    expect(screen.getByRole('img', { name: 'NVDA in your account' }).textContent).toBe('');
    expect(screen.getByRole('img').contains(screen.getByText('Limit 10%'))).toBe(false);
  });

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

  it('names one fill too when it has a figure, each figure after its name', () => {
    render(<RangeBar fills={[{ name: 'CBA.AX', share: 0.38, tone: 'accent', figure: '38%' }]} mark={{ at: 0.2, name: 'Your limit', figure: '20%' }} label="CBA.AX is 38% of your portfolio" />);
    expect(fills()).toEqual([['CBA.AX', '0%', '38%']]);
    expect(key()).toEqual(['CBA.AX 38%', 'Your limit 20%']);
  });

  it('leaves its key out when several bars share one, and still marks the limit', () => {
    render(<RangeBar bare fills={[{ name: 'Busy day', share: 0.8, tone: 'positive' }]} mark={{ at: 0.5, name: 'A normal day' }} label="Busy day, 2.0x, over a normal day" />);
    expect(bar().querySelector('p')).toBeNull();
    expect(screen.getByRole('img', { name: 'Busy day, 2.0x, over a normal day' }).querySelector('[data-range-mark]')).toBeTruthy();
  });

  it('stops at the end of the track', () => {
    render(<RangeBar fills={[{ name: 'Held', share: 0.8, tone: 'quiet' }, { name: 'This trade', share: 0.6, tone: 'accent' }]} mark={{ at: 0.5, name: 'Limit 10%' }} label="NVDA in your account" />);
    expect(fills()).toEqual([['Held', '0%', '80%'], ['This trade', '80%', '20%']]);
  });

  it('with nothing known, draws the empty track with no mark and no key', () => {
    render(<RangeBar fills={[]} mark={{ at: 0.5, name: 'Limit 10%' }} label="NVDA in your account: not known" />);
    expect(fills()).toEqual([]);
    expect(screen.getByRole('img').querySelector('[data-range-mark]')).toBeNull();
    expect(bar().querySelector('p')).toBeNull();
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('NVDA in your account: not known');
  });

  it('keeps a mark that is known on an empty track, with a name and figure over it', () => {
    render(<RangeBar head={{ name: 'Since 23 Jun', figure: 'A$0' }} fills={[{ name: 'So far', share: 0, tone: 'blue' }]} mark={{ at: 0.6, name: 'Your path', known: true }} label="Your path so far" />);
    expect(fills()).toEqual([]);
    expect(screen.getByRole('img').querySelector<HTMLElement>('[data-range-mark]')?.style.left).toBe('60%');
    expect(bar().querySelector('[data-range-head]')?.textContent).toBe('Since 23 Jun A$0');
    expect(bar().textContent).toContain('Your path');
  });

  it('has one key for several bars when their marks are not named', () => {
    render(<><RangeBar fills={[{ name: 'What happened', share: 0.4, tone: 'own' }]} mark={{ at: 0.5 }} label="You added" /><RangeKey fill={{ name: 'What happened', tone: 'own' }} mark="What the path assumed" /></>);
    expect(bar().querySelector('p')).toBeNull();
    expect(document.querySelector('[data-range-key]')?.textContent).toBe('What happenedWhat the path assumed');
  });
});

describe('SpanDashes', () => {
  it('is one image by its label: a word at each end with four dashes between', () => {
    render(<SpanDashes from="Today" to="24 Dec 2027" label="The 12-month tax discount starts 24 Dec 2027" />);
    const span = screen.getByRole('img', { name: 'The 12-month tax discount starts 24 Dec 2027' });
    expect(Array.from(span.children, (part) => part.textContent)).toEqual(['Today', '', '', '', '', '24 Dec 2027']);
    // Nothing is in progress, so no dash differs from another.
    expect(new Set(Array.from(span.querySelectorAll('[data-span-dash]'), (dash) => dash.className)).size).toBe(1);
  });
});
