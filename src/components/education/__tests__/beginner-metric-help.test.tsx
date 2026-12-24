// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { MetricHelp } from '@/components/education/MetricHelp';

afterEach(cleanup);

it.each(['revenue-growth', 'gross-margin', 'eps-growth', 'ebitda', 'ev-ebitda', 'price-to-sales', 'earnings-per-share', 'free-cash-flow'])('%s explains meaning, use and limits on one tap', (moduleId) => {
  render(<MetricHelp moduleId={moduleId} />);
  const trigger = screen.getByRole('button');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(trigger);
  const tip = document.querySelector('[data-metric-tip]') as HTMLElement;
  expect(within(tip).getByText('Why it matters')).toBeTruthy();
  expect(within(tip).getByText('Limits')).toBeTruthy();
  expect(tip.querySelector('a')?.getAttribute('href')).toContain(moduleId);
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
});
