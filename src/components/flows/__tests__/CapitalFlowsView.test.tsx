// @vitest-environment jsdom
/** The insider trades are invented examples; no link may present one as a real Form 4. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { CapitalFlowsView } from '@/components/flows/CapitalFlowsView';
import { listCapex } from '@/lib/capex-events';
import { listInsiderFlow } from '@/lib/insider-flow';

afterEach(cleanup);

it('explains why invented rows are withheld', () => {
  render(<CapitalFlowsView />);
  expect(screen.getByRole('note').textContent).toContain('Example data is withheld');
  expect(screen.queryByText(listInsiderFlow()[0].context)).toBeNull();
  expect(screen.queryByText(listCapex()[0].summary)).toBeNull();
});
