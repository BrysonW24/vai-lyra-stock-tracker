// @vitest-environment jsdom
/** The map shown must belong to the theme picked, including what would prove the thesis wrong. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SupplyChainGraph } from '@/components/supply-chain/SupplyChainGraph';
import { getNodesForTheme, getThemes } from '@/lib/world-radar';

afterEach(cleanup);

const [first, second] = getThemes();

describe('SupplyChainGraph', () => {
  it('opens on the first theme with its falsifier and every node scored', () => {
    render(<SupplyChainGraph />);
    expect(screen.getByText(first.falsifier)).toBeTruthy();
    expect(screen.getAllByText('Demand').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Upstream / bottleneck').length).toBeGreaterThan(0);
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
  render(<SupplyChainGraph initialSlug={first.slug} />);
  const nodes = getNodesForTheme(first.slug);
  const tightest = nodes.reduce((a, b) => (b.bottleneck > a.bottleneck ? b : a));
  expect(screen.getByText('Tightest link')).toBeTruthy();
  expect(screen.getByText('What would break this')).toBeTruthy();
  const other = nodes.find((n) => n.id !== tightest.id)!;
  fireEvent.click(screen.getByRole('button', { name: new RegExp(other.name) }));
  expect(screen.getByRole('button', { name: new RegExp(other.name) }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: new RegExp(tightest.name) }).getAttribute('aria-pressed')).toBe('false');
});
