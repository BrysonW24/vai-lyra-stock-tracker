// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildInvestigationGraph } from '@/lib/findings/graph';

let inv: string | null = null;
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {} }),
  usePathname: () => '/graph',
  useSearchParams: () => new URLSearchParams(inv ? { inv } : {}),
}));
vi.mock('@/lib/ticker-logos', () => ({ tickerLogoSources: () => [] }));

import { InvestigationGraph } from '@/components/findings/InvestigationGraph';

afterEach(() => { cleanup(); inv = null; });

describe('the connections map layout', () => {
  it('says the map is an example, as a notice, and ends on a source line', () => {
    render(<InvestigationGraph />);
    expect(screen.getByText('Example map.')).toBeTruthy();
    expect(screen.getByText(/Drawn from example findings/)).toBeTruthy();
    expect(screen.queryByText('Selected')).toBeNull();
  });

  it('shows a Selected card with the name, its kind and how many it links to', () => {
    const node = buildInvestigationGraph().nodes[0]!;
    inv = `company:${node.id}`;
    render(<InvestigationGraph />);
    const card = screen.getByRole('region', { name: 'Selected name' });
    expect(card.textContent).toContain(node.name);
    expect(card.textContent).toMatch(/Linked to \d+:|No links yet/);
  });
});
