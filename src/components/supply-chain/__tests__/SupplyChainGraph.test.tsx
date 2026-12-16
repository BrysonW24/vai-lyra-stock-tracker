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
    expect(screen.getByText('Demand')).toBeTruthy();
    expect(screen.getByText('Upstream / bottleneck')).toBeTruthy();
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
