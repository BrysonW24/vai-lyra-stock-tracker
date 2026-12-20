// @vitest-environment jsdom
/**
 * explore-economy.html frame 3 as its own page, how a figure opens on a phone: the render's back row, the
 * figure with its change and companion, the chart, its parts and the next figures, its Chart Pack section,
 * Ask Lyra and what it measures. The verdict is one line; what it means is one tap deeper.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

import { EconomyFigure } from '@/components/economy/EconomyReport';
import { JUNE_2026, indicator } from '@/lib/economy/__tests__/fixtures';
import { readEconomy } from '@/lib/economy/read';

afterEach(cleanup);

it('heads the figure with the page it belongs to, then its label and period, the figure, its change and its companion', () => {
  render(<EconomyFigure read={readEconomy(JUNE_2026)} id="cpi" today="2026-12-18" />);
  expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(["Australia's economy"]);
  expect(screen.getByLabelText('Back')).toBeTruthy();
  expect(screen.getByText('Inflation · year to Sep 2026')).toBeTruthy();
  // Rising inflation is bad for households, so its change is in the down tone, as drawn.
  const change = screen.getByText(/^up from /);
  expect(change.className).toContain('text-negative');
  expect(screen.getByText('Trimmed mean 3.6%. The RBA aims for 2 to 3%.')).toBeTruthy();
});

it('draws the chart in a card from 3 years, then the parts and the next figures', () => {
  render(<EconomyFigure read={readEconomy(JUNE_2026)} id="cpi" today="2026-12-18" />);
  expect(screen.getByText("Lyra's chart from ABS data.")).toBeTruthy();
  const parts = screen.getByRole('region', { name: 'The parts' });
  expect(within(parts).getByText('Headline')).toBeTruthy();
  expect(within(parts).getByText('Trimmed mean')).toBeTruthy();
  expect(parts.textContent).toContain('ABS · 6 Jan 2027');
});

it('opens its Chart Pack section, asks Lyra, and says what it measures with its release and calendar', () => {
  render(<EconomyFigure read={readEconomy(JUNE_2026)} id="cpi" today="2026-12-18" />);
  const pack = within(screen.getByRole('region', { name: 'In the Chart Pack' })).getByRole('link');
  expect(pack.getAttribute('href')).toBe('/economy/chart-pack?section=australian-inflation');
  expect(screen.getByRole('button', { name: 'Ask Lyra' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'What this measures' })).toBeTruthy();
  expect(screen.getByRole('link', { name: /ABS calendar/ }).getAttribute('target')).toBe('_blank');
});

it('keeps the verdict as one line, and its answer, related figures and sources one tap down, each related figure opening its own page', () => {
  const read = readEconomy(JUNE_2026);
  render(<EconomyFigure read={read} id="unemployment" today="2026-12-18" />);
  const jobs = read.questions.find((q) => q.indicators.some((i) => i.id === 'unemployment'))!;
  const fold = screen.getByText('What this means').closest('details')!;
  expect(fold.open).toBe(false);
  expect(fold.textContent).toContain(jobs.answer);
  expect(fold.textContent).toContain('What this cannot tell you');
  expect(fold.textContent).toContain('Where these numbers come from');
  const rows = [...fold.querySelectorAll('a[href^="/economy/"]')].map((a) => a.getAttribute('href'));
  expect(rows).toEqual(jobs.indicators.filter((i) => i.id !== 'unemployment').map((i) => `/economy/${i.id}`));
});

it('names a figure that could not be fetched, and says so when nothing could be', () => {
  const read = readEconomy(JUNE_2026.map((i) => i.id === 'cashRate' ? indicator('cashRate', { provenance: 'unavailable' }) : i));
  const one = render(<EconomyFigure read={read} id="cashRate" today="2027-02-11" />);
  expect(screen.getByText('Cash rate')).toBeTruthy();
  expect(screen.getByText('Not available')).toBeTruthy();
  expect(screen.getByText('RBA figure did not load. Tried 11 Feb.')).toBeTruthy();
  one.unmount();
  render(<EconomyFigure read={readEconomy([])} id="cpi" />);
  expect(screen.getByText('No official figures available')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});
