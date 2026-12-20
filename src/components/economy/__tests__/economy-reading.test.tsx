// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { EconomyReading } from '@/components/economy/EconomyReading';
import { THRESHOLDS } from '@/lib/economy/read';

afterEach(cleanup);

it('keeps the two explanations that sat under the tiles, one sentence to a line, with a way back to the figures', () => {
  render(<EconomyReading />);
  expect(screen.getByRole('heading', { level: 1, name: 'How to read these figures' })).toBeTruthy();
  expect(screen.getByLabelText('Back').getAttribute('href')).toBe('/economy');
  expect(screen.getByRole('heading', { name: 'How to read these numbers' })).toBeTruthy();
  expect(screen.getByText('Bigger is not the same as better off.')).toBeTruthy();
  expect(screen.getByText('It can grow just because there are more people.')).toBeTruthy();
  expect(screen.getByText('Government spending is not good or bad on its own.')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'The rules Lyra reads by' })).toBeTruthy();
  expect(document.body.textContent).toContain(`Growth reads healthy at ${THRESHOLDS.gdpAnnualSolid}% or more a year in total`);
  expect(screen.getByText(`Real wages within ${THRESHOLDS.realWageFlatBand} points of zero count as flat.`)).toBeTruthy();
  expect(screen.getByText('Research context, not financial advice.')).toBeTruthy();
  expect(screen.getByText('Lyra does not forecast the economy or RBA decisions.')).toBeTruthy();
});
