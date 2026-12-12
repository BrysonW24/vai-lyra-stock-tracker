// @vitest-environment jsdom
/** Every filing and quote on this screen is an example, and the screen has to say so first. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { FilingsView } from '@/components/filings/FilingsView';
import { listFilings } from '@/lib/filings';

afterEach(cleanup);

it('explains why invented rows are withheld', () => {
  render(<FilingsView />);
  expect(screen.getByRole('note').textContent).toContain('Example data is withheld');
  expect(screen.queryByText(listFilings()[0].whatChanged)).toBeNull();
  expect(screen.queryAllByRole('link')).toHaveLength(0);
});
