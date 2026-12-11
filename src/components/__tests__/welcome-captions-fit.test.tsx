// @vitest-environment jsdom
/**
 * The welcome page's "From signal to self-driving research" drawings fit the card's 120px height,
 * so they are drawn at 1:1 and never grow. A label wider than the drawing's 200 units was cut off
 * on a phone ("RSI 25 · MACD 30 · PRICE 15 · TREND" and no "VOL 15", 0.200.0 at 375px). Each line
 * of text must fit inside the drawing, measured at a monospace advance of 0.6em per character.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { UltimateGoals } from '@/components/landing/UltimateGoals';

afterEach(cleanup);

const MONO_ADVANCE = 0.6;

function attr(el: Element | null, name: string): string | null {
  for (let node = el; node && node.tagName.toLowerCase() !== 'svg'; node = node.parentElement) {
    const value = node.getAttribute(name);
    if (value !== null) return value;
  }
  return null;
}

describe('welcome drawings keep every label inside the drawing', () => {
  it('no line of text runs past the 200-unit drawing it sits in', () => {
    const { container } = render(<UltimateGoals />);
    const drawings = Array.from(container.querySelectorAll('svg')).filter((svg) => svg.querySelector('text'));
    expect(drawings.length).toBeGreaterThanOrEqual(3);
    const spills: string[] = [];
    for (const svg of drawings) {
      const [minX, , width] = (svg.getAttribute('viewBox') ?? '0 0 0 0').split(/\s+/).map(Number);
      for (const text of Array.from(svg.querySelectorAll('text'))) {
        const lines = text.querySelectorAll('tspan').length ? Array.from(text.querySelectorAll('tspan')) : [text];
        for (const line of lines) {
          const content = line.textContent ?? '';
          const size = Number(attr(line, 'fontSize') ?? attr(line, 'font-size'));
          expect(size, content).toBeGreaterThanOrEqual(12);
          const lineWidth = content.length * size * MONO_ADVANCE;
          const x = Number(line.getAttribute('x') ?? text.getAttribute('x'));
          const anchor = attr(line, 'textAnchor') ?? attr(line, 'text-anchor') ?? 'start';
          const left = anchor === 'middle' ? x - lineWidth / 2 : anchor === 'end' ? x - lineWidth : x;
          if (left < minX - 0.5 || left + lineWidth > minX + width + 0.5) {
            spills.push(`"${content}" ${left.toFixed(0)}..${(left + lineWidth).toFixed(0)} of ${minX}..${minX + width}`);
          }
        }
      }
    }
    expect(spills).toEqual([]);
  });

  it('each gate label fits inside its box ("RISK ✓" ran over a 42-unit box)', () => {
    const { container } = render(<UltimateGoals />);
    const gates = Array.from(container.querySelectorAll('g')).filter((g) => g.querySelector(':scope > rect') && g.querySelector(':scope > text'));
    expect(gates.length).toBe(3);
    for (const gate of gates) {
      const box = gate.querySelector(':scope > rect')!;
      const label = gate.querySelector(':scope > text')!;
      const width = (label.textContent ?? '').length * 12 * MONO_ADVANCE;
      const centre = Number(label.getAttribute('x'));
      const left = Number(box.getAttribute('x'));
      const right = left + Number(box.getAttribute('width'));
      expect(centre - width / 2, label.textContent ?? '').toBeGreaterThanOrEqual(left + 2);
      expect(centre + width / 2, label.textContent ?? '').toBeLessThanOrEqual(right - 2);
    }
  });
});
