// @vitest-environment jsdom
/** The insider trades are invented examples; no link may present one as a real Form 4. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CapitalFlowsView } from '@/components/flows/CapitalFlowsView';
import { listCapex } from '@/lib/capex-events';
import { listInsiderFlow } from '@/lib/insider-flow';

afterEach(cleanup);

describe('CapitalFlowsView', () => {
  it('says the trades and plans are examples before the first one', () => {
    render(<CapitalFlowsView />);
    const note = screen.getByRole('note');
    expect(note.textContent).toMatch(/not a live filing feed/);
    const firstRow = screen.getByText(listInsiderFlow()[0].context);
    expect(note.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows every trade and expansion plan, and no trade claims to be a filed Form 4', () => {
    render(<CapitalFlowsView />);
    expect(screen.getAllByRole('link', { name: /Sample - not a real filing/ })).toHaveLength(listInsiderFlow().length);
    expect(screen.queryByRole('link', { name: /SEC Form 4/ })).toBeNull();
    for (const event of listCapex()) expect(screen.getByText(event.summary)).toBeTruthy();
  });
});
