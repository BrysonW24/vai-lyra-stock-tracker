// @vitest-environment jsdom
/** Row 509 (V5-049): the radar says, under its first action word, that it is a view on the reader's rule and not advice. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignalTable } from '@/components/SignalTable';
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
    expect(line.textContent).toMatch(/view on the rule you set, not personal advice/);
    expect(line.compareDocumentPosition(document.querySelector('table')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
