// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FigureSource } from '../FigureSource';
import { STORED_HOURLY_RSI_SOURCE } from '@/lib/figures/sources';
import { MacdFigureSource } from '@/components/MacdFigureSource';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(cleanup);

describe('FigureSource (row 521, D1)', () => {
  it('opens on a tap with the source, how it is worked out, its age and its data timestamp, and closes on Escape', () => {
    const read = new Date(Date.now() - 3 * 60_000).toISOString();
    render(<FigureSource id="A01" label="the price" asOf={read} />);
    const button = screen.getByRole('button', { name: 'Where the price comes from' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('note')).toBeNull();
    fireEvent.click(button);
    const note = screen.getByRole('note');
    expect(note.textContent).toContain('Yahoo Finance market prices');
    expect(note.textContent).toContain('Timing depends on the available market data');
    expect(note.textContent).toMatch(/Data time\.\s*3m ago|Data time\.\s*3 min/i);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('says a sample figure is not read from a market source', () => {
    render(<FigureSource id="A01" label="the price" sample />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('note').textContent).toContain('not read from a market source');
  });

  it('explains the move source and uses the available data time without promising freshness', () => {
    const read = new Date(Date.now() - 3 * 60_000).toISOString();
    render(<FigureSource id="A03" label="the price movement" asOf={read} />);
    fireEvent.click(screen.getByRole('button', { name: 'Where the price movement comes from' }));
    const note = screen.getByRole('note');
    expect(note.textContent).toContain('Yahoo Finance market prices');
    expect(note.textContent).toContain('If an hourly change is shown');
    expect(note.textContent).toMatch(/Data time\.\s*3m ago|Data time\.\s*3 min/i);
    expect(note.textContent).not.toMatch(/fresh|live price/i);
  });

  it('shows nothing for a figure with no entry', () => {
    const { container } = render(<FigureSource id="Z99" label="x" />);
    expect(container.innerHTML).toBe('');
  });

  it('distinguishes daily RSI read time, stored hourly bars, and a sample', () => {
    const read = new Date(Date.now() - 3 * 60_000).toISOString();
    const daily = render(<FigureSource id="A08" label="RSI" asOf={read} />);
    fireEvent.click(screen.getByRole('button', { name: 'Where RSI comes from' }));
    expect(screen.getByRole('note').textContent).toContain('Yahoo Finance daily price bars');
    expect(screen.getByRole('note').textContent).toContain('Data time');
    daily.unmount();

    const hourly = render(<FigureSource id="A08" label="RSI" sourceText={STORED_HOURLY_RSI_SOURCE} />);
    fireEvent.click(screen.getByRole('button', { name: 'Where RSI comes from' }));
    expect(screen.getByRole('note').textContent).toContain('provider and read time were not stored');
    expect(screen.getByRole('note').textContent).not.toContain('Data time');
    hourly.unmount();

    render(<FigureSource id="A08" label="RSI" sample />);
    fireEvent.click(screen.getByRole('button', { name: 'Where RSI comes from' }));
    expect(screen.getByRole('note').textContent).toContain('Sample figure');
  });

  it('distinguishes daily MACD data time, stored hourly unknown read time, and a sample', () => {
    const read = new Date(Date.now() - 3 * 60_000).toISOString();
    const signal = demoDashboardData.signals[0];
    const daily = render(<MacdFigureSource signal={{ ...signal, scoredOn: 'daily', lastUpdated: read }} solo={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Where the MACD histogram comes from' }));
    expect(screen.getByRole('note').textContent).toContain('Yahoo Finance daily closing prices');
    expect(screen.getByRole('note').textContent).toContain('Data time');
    daily.unmount();

    const stored = render(<MacdFigureSource signal={{ ...signal, scoredOn: undefined, sample: undefined }} solo={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Where the MACD histogram comes from' }));
    expect(screen.getByRole('note').textContent).toContain('original provider and read time were not stored');
    expect(screen.getByRole('note').textContent).not.toContain('Data time');
    stored.unmount();

    render(<MacdFigureSource signal={{ ...signal, sample: true }} solo={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Where the MACD histogram comes from' }));
    expect(screen.getByRole('note').textContent).toContain('Sample figure');
    cleanup();

    render(<MacdFigureSource signal={{ ...signal, scoredOn: undefined, sample: undefined }} solo />);
    fireEvent.click(screen.getByRole('button', { name: 'Where the MACD histogram comes from' }));
    expect(screen.getByRole('note').textContent).toContain('Sample figure');
  });
});
