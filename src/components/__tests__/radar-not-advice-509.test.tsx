// @vitest-environment jsdom
/** Row 509 (V5-049): the radar says, under its first action word, that it is a view on the reader's rule and not advice. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignalTable } from '@/components/SignalTable';
import { DirectCallsProvider } from '@/components/DirectCalls';
import { demoDashboardData } from '@/lib/demo-data';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => '/radar', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));

beforeEach(installMemoryStorage);
afterEach(cleanup);

describe('radar advice line', () => {
  it('is on the radar table, above the rows', () => {
    render(<SignalTable signals={demoDashboardData.signals} portfolioSymbols={[]} watchlistSymbols={[]} />);
    const line = screen.getByTestId('radar-not-advice');
    expect(line.textContent).toMatch(/Action words follow scanner states/);
    expect(line.textContent).toMatch(/Use each reading with your own rules/);
    expect(line.compareDocumentPosition(document.querySelector('table')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('explains a retained Action word with the same scanner facts in its cell and phone drawer', async () => {
    const signal = demoDashboardData.signals[0];
    const { container } = render(
      <DirectCallsProvider value>
        <SignalTable signals={[signal]} portfolioSymbols={[]} watchlistSymbols={[]} />
      </DirectCallsProvider>,
    );
    const row = container.querySelector('tbody tr') as HTMLTableRowElement;
    const action = within(row).getByText('buy review');
    expect(action.parentElement?.textContent).toContain(`Scanner: strong setup · ${signal.score}/100 · +${signal.scoreDelta} points`);

    fireEvent.click(screen.getByRole('button', { name: `Explain ${signal.symbol} signal` }));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText('Action state').parentElement?.textContent).toContain('buy review');
    expect(drawer.textContent).toContain(`${signal.symbol}: scanner state strong setup; score ${signal.score}/100; reported change +${signal.scoreDelta} points.`);
    expect(drawer.textContent).toContain('Use the reading with your own rules; it is research, not personal advice.');
  });
});
