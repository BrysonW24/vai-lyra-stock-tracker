// @vitest-environment jsdom
/** The map shown must belong to the theme picked, including what would prove the thesis wrong. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SupplyChainGraph } from '@/components/supply-chain/SupplyChainGraph';
import { getNodesForTheme, getThemes } from '@/lib/world-radar';

afterEach(cleanup);

const [first, second] = getThemes();

describe('SupplyChainGraph', () => {
  it('opens on the first theme with its falsifier and every node scored', () => {
    render(<SupplyChainGraph />);
    expect(screen.getByText(first.falsifier)).toBeTruthy();
    expect(screen.getAllByText('Tier 1').length).toBeGreaterThan(0);
    expect(screen.queryByText('Upstream / bottleneck')).toBeNull();
    expect(screen.getAllByTitle('Bottleneck score')).toHaveLength(getNodesForTheme(first.slug).length);
  });

  it('swaps the thesis, falsifier and nodes together when another theme is picked', () => {
    render(<SupplyChainGraph />);
    fireEvent.click(screen.getByRole('button', { name: `${second.emoji} ${second.name}` }));
    expect(screen.getByText(second.falsifier)).toBeTruthy();
    expect(screen.queryByText(first.falsifier)).toBeNull();
    expect(screen.getAllByTitle('Bottleneck score')).toHaveLength(getNodesForTheme(second.slug).length);
  });
});

it('switches the phone map and its evidence together', () => {
  render(<SupplyChainGraph initialSlug={first.slug} />);
  fireEvent.change(screen.getByRole('combobox', { name: 'Supply chain theme' }), { target: { value: second.slug } });
  expect(screen.getByText(second.falsifier)).toBeTruthy();
  expect(screen.queryByText(first.falsifier)).toBeNull();
  expect(screen.getAllByTitle('Bottleneck score')).toHaveLength(getNodesForTheme(second.slug).length);
});

it('opens on the tightest link, names its companies, and opens another link on a tap', () => {
  const { container } = render(<SupplyChainGraph initialSlug={first.slug} />);
  const nodes = getNodesForTheme(first.slug);
  const tightest = nodes.reduce((a, b) => (b.bottleneck > a.bottleneck ? b : a));
  expect(screen.getByText('Tightest link')).toBeTruthy();
  expect(screen.getByText('What would break the whole chain')).toBeTruthy();
  expect(screen.getAllByText(/set by hand in June 2026/).length).toBeGreaterThan(1);
  expect(container.textContent).toContain('Written research, not a live feed');
  for (const link of container.querySelectorAll('a')) expect(link.getAttribute('href') ?? '').not.toMatch(/\/ticker\//);
  expect(container.querySelector('a[href^="/tickers/"]')).toBeTruthy();
  const other = nodes.find((n) => n.id !== tightest.id)!;
  fireEvent.click(screen.getByRole('button', { name: new RegExp(other.name) }));
  expect(screen.getByRole('button', { name: new RegExp(other.name) }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: new RegExp(tightest.name) }).getAttribute('aria-pressed')).toBe('false');
});

it('draws valid HTML: no list item inside a list item, and React reports no nesting problem', () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { container } = render(<SupplyChainGraph initialSlug={first.slug} />);
  expect(container.querySelectorAll('li li')).toHaveLength(0);
  expect(container.querySelectorAll('p div, p ul, p section, p h2')).toHaveLength(0);
  const nesting = errors.mock.calls.filter((call) => /cannot be a descendant|cannot contain|validateDOMNesting|hydrat/i.test(String(call[0])));
  errors.mockRestore();
  expect(nesting).toEqual([]);
});
