// @vitest-environment jsdom
/** Row 574: a ticker page says when the reader holds or watches that name, and links to each. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { YourBookOnName } from '@/components/YourBookOnName';
import { addLocalHolding } from '@/lib/local-portfolio';
import { addLocalWatchItem } from '@/lib/local-watchlist';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

describe('your book on a name', () => {
  it('on an account: a held name links to Portfolio and a watched name links to Watchlist', () => {
    render(<YourBookOnName symbol="NVDA" mode="supabase" heldLots={2} watching />);
    expect(screen.getByText(/You hold NVDA \(2 lots\)\./)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See it in Portfolio' }).getAttribute('href')).toBe('/portfolio');
    expect(screen.getByRole('link', { name: 'See it in Watchlist' }).getAttribute('href')).toBe('/watchlist');
    expect(screen.getByRole('link', { name: 'See it in Portfolio' }).className).toContain('min-h-11');
  });

  it('says nothing for a name that is neither held nor watched', () => {
    const { container } = render(<YourBookOnName symbol="NVDA" mode="supabase" heldLots={0} watching={false} />);
    expect(container.textContent).toBe('');
  });

  it('a held name alone does not claim a watch rule', () => {
    render(<YourBookOnName symbol="AMD" mode="supabase" heldLots={1} watching={false} />);
    expect(screen.getByText(/You hold AMD\./)).toBeTruthy();
    expect(screen.queryByText(/watch rule/)).toBeNull();
  });

  it('in Solo it reads the book on this device', async () => {
    addLocalHolding({ symbol: 'NVDA', quantity: 3, averageBuyPrice: 100 });
    addLocalWatchItem({ symbol: 'NVDA', targetBuyPrice: 90 });
    render(<YourBookOnName symbol="nvda" mode="solo" heldLots={0} watching={false} />);
    await waitFor(() => expect(screen.getByText(/You hold nvda\./)).toBeTruthy());
    expect(screen.getByText(/You have a watch rule on nvda\./)).toBeTruthy();
  });

  it('in Solo, a name that is not in the device book says nothing', async () => {
    addLocalHolding({ symbol: 'AMD', quantity: 3, averageBuyPrice: 100 });
    const { container } = render(<YourBookOnName symbol="NVDA" mode="solo" heldLots={0} watching={false} />);
    await waitFor(() => expect(container.textContent).toBe(''));
  });
});
