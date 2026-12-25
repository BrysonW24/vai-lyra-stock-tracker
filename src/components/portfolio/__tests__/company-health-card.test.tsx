// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

vi.mock('next/link', () => ({ default: ({ href, prefetch, children }: { href: string; prefetch?: boolean; children?: ReactNode }) => <a href={href} data-prefetch={String(prefetch)}>{children}</a> }));
import { CompanyHealthCard } from '../CompanyHealthCard';

const fetchMock = vi.fn();
const card = () => screen.getByRole('region', { name: 'Company health' });
const hrefOf = (symbol: string) => `/tickers/${symbol}`;
const holdings = (...symbols: string[]) => symbols.map((symbol) => ({ symbol }));

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(Response.json({ health: {
    NVDA: { words: '4 of 5 checks pass', year: 'Year to 31 Dec 2025', passed: 4, known: 5 },
    'CBA.AX': { words: 'No checks for ASX shares yet' },
  } }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Company health on Portfolio', () => {
  it('draws a dot a check, a hollow one for a check not passed, and none where there is no count', async () => {
    render(<CompanyHealthCard hrefOf={hrefOf} holdings={holdings('NVDA', 'CBA.AX', 'NVDA')} />);
    await screen.findByText('4 of 5 checks pass');
    const [nvda, cba, ...rest] = within(card()).getAllByRole('listitem');
    expect(rest).toEqual([]);
    expect(nvda!.querySelectorAll('[data-check="pass"]')).toHaveLength(4);
    expect(nvda!.querySelectorAll('[data-check="not"]')).toHaveLength(1);
    expect(nvda!.textContent).toContain('Year to 31 Dec 2025');
    expect(cba!.textContent).toContain('No checks for ASX shares yet');
    expect(cba!.querySelectorAll('[data-check]')).toHaveLength(0);
    expect(card().textContent).toContain('yearly accounts filed with the SEC');
  });

  it('sends the symbols in the body, never in the address', async () => {
    render(<CompanyHealthCard hrefOf={hrefOf} holdings={holdings('NVDA')} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/holdings/health');
    expect(JSON.parse(init.body)).toEqual({ symbols: ['NVDA'] });
    expect(init.credentials).toBe('omit');
    // Opening the row asks for that page; drawing it does not.
    expect(screen.getByRole('link').getAttribute('data-prefetch')).toBe('false');
  });

  it('has every row before the answer, and says not read when none comes', async () => {
    fetchMock.mockRejectedValue(new Error('down'));
    render(<CompanyHealthCard hrefOf={hrefOf} holdings={holdings('NVDA', 'CBA.AX')} />);
    expect(within(card()).getAllByRole('listitem')).toHaveLength(2);
    expect(await screen.findAllByText('Not read just now')).toHaveLength(2);
  });

  it('shows five and offers the rest', async () => {
    render(<CompanyHealthCard hrefOf={hrefOf} holdings={holdings('A', 'B', 'C', 'D', 'E', 'F')} />);
    expect(within(card()).getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 6' }));
    expect(within(card()).getAllByRole('listitem')).toHaveLength(6);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  });

  it('asks nothing about a retired holding, and has no card for a book of only those', () => {
    const { container } = render(<CompanyHealthCard hrefOf={hrefOf} holdings={[{ symbol: 'ANSS', retired: true }]} />);
    expect(container.innerHTML).toBe('');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
