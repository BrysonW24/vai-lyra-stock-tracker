// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { StrategyLab } from '@/components/strategy/StrategyLab';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/strategy-lab', useSearchParams: () => new URLSearchParams() }));
afterEach(cleanup);

it('explains each matches field, keeps the key fixed and the status last, and sorts raw score without changing the strategy', () => {
  const amd = demoDashboardData.signals.find((signal) => signal.symbol === 'AMD')!;
  const signals = [amd, { ...amd, symbol: 'ZZZ', score: 20, rsi: 35, histDelta: 0.2 }];
  const { container } = render(<StrategyLab signals={signals} />);
  const table = container.querySelector('table')!;
  expect(table.getAttribute('class')).toContain('text-[12px]');
  expect(table.querySelector('caption')?.textContent).toContain('Current names matching');
  const headings = [...table.querySelectorAll('thead th')];
  expect(headings).toHaveLength(6);
  for (const heading of headings) {
    expect(heading.getAttribute('scope')).toBe('col');
    expect(heading.getAttribute('aria-description')?.length).toBeGreaterThan(15);
    expect(heading.getAttribute('title')).toBe(heading.getAttribute('aria-description'));
  }
  expect(headings[0].className).toContain('left-0');
  expect(headings[5].textContent).toBe('Status');
  expect(headings[5].querySelector('button')).toBeNull();
  expect(headings[1].className).toContain('min-h-[44px]');
  const order = () => [...table.querySelectorAll('tbody tr')].map((row) => row.querySelector('td')?.textContent?.trim().split(' ')[0]);
  expect(order()).toEqual(['AMD', 'ZZZ']);
  fireEvent.click(screen.getByRole('button', { name: 'Sort by Score' }));
  expect(headings[1].getAttribute('aria-sort')).toBe('ascending');
  expect(order()).toEqual(['ZZZ', 'AMD']);
  fireEvent.click(screen.getByRole('button', { name: /Sort by Score, currently ascending/ }));
  expect(order()).toEqual(['AMD', 'ZZZ']);
});
