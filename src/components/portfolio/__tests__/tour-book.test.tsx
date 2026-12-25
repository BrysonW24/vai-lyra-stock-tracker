// @vitest-environment jsdom
/** Look around: Sample or Mine is chosen once, kept on the device, and read the same by every page that asks. */
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TourBookSwitch, useTourBook } from '@/components/portfolio/TourBookSwitch';
import { addLocalHolding, chooseTourBook, loadLocalHoldings, loadTourBook, removeLocalHolding, saveLocalHoldings } from '@/lib/local-portfolio';

const BHP = { symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40 };
const CBA = { symbol: 'CBA.AX', quantity: 5, averageBuyPrice: 100 };

/** What this browser keeps. `full` is a private window: it reads, and refuses to keep anything. */
let store: Map<string, string>;
let full: boolean;
beforeEach(() => {
  store = new Map();
  full = false;
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (full) throw new Error('QuotaExceededError');
        store.set(key, String(value));
      },
      removeItem: (key: string) => void store.delete(key),
    },
  });
});
afterEach(cleanup);

/** Two places on two pages that read the same choice. */
function Pages() {
  const home = useTourBook();
  const portfolio = useTourBook();
  return (
    <>
      <TourBookSwitch book={home} />
      <p>{`Home shows ${home}, Portfolio shows ${portfolio}`}</p>
    </>
  );
}

describe('Sample or Mine on Look around', () => {
  it('opens on the sample for a visitor who has kept nothing here', () => {
    expect(loadTourBook()).toBe('sample');
    expect(renderHook(() => useTourBook()).result.current).toBe('sample');
  });

  it('opens on their own once a holding is kept here', () => {
    saveLocalHoldings([BHP]);
    expect(renderHook(() => useTourBook()).result.current).toBe('mine');
  });

  it('a tap changes every page that reads it, and the next visit opens on the same one', () => {
    render(<Pages />);
    fireEvent.click(screen.getByRole('radio', { name: 'Mine' }));
    expect(screen.getByText('Home shows mine, Portfolio shows mine')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Mine' }).getAttribute('aria-checked')).toBe('true');
    cleanup();
    render(<Pages />);
    expect(screen.getByText('Home shows mine, Portfolio shows mine')).toBeTruthy();
  });

  it('a choice of Sample holds while they keep holdings here, until they add another', () => {
    saveLocalHoldings([BHP]);
    const { result } = renderHook(() => useTourBook());
    act(() => chooseTourBook('sample'));
    expect(result.current).toBe('sample');
    act(() => void removeLocalHolding('BHP.AX'));
    expect(result.current).toBe('sample');
    act(() => void addLocalHolding(CBA));
    expect(result.current).toBe('mine');
  });

  it('a first holding kept here is Mine with no tap, and it stays Mine when that holding is removed', () => {
    const { result } = renderHook(() => useTourBook());
    act(() => void addLocalHolding(BHP));
    expect(result.current).toBe('mine');
    act(() => void removeLocalHolding('BHP.AX'));
    expect(loadLocalHoldings()).toEqual([]);
    expect(result.current).toBe('mine');
    // The next visit opens on the same one.
    expect(loadTourBook()).toBe('mine');
  });

  it('a private window still switches the page it is on', () => {
    full = true;
    const { result } = renderHook(() => useTourBook());
    act(() => chooseTourBook('mine'));
    expect(result.current).toBe('mine');
    expect(loadTourBook()).toBe('sample');
  });

  it('a stored word it does not know is not a choice', () => {
    store.set('lyra.tour.book', 'someone-elses');
    expect(loadTourBook()).toBe('sample');
  });

  it('switching never changes what is kept', () => {
    saveLocalHoldings([BHP, CBA]);
    const kept = loadLocalHoldings();
    chooseTourBook('sample');
    chooseTourBook('mine');
    expect(loadLocalHoldings()).toEqual(kept);
  });

  it('the page the server sends shows the sample, so the first paint is never an empty Mine', () => {
    saveLocalHoldings([BHP]);
    expect(renderToString(<Pages />)).toContain('Home shows sample, Portfolio shows sample');
  });
});
