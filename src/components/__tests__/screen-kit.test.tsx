// @vitest-environment jsdom
/** The pieces a redesigned screen is made of. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Action, HeadlineFigure, PlainRow, SourceLine } from '@/components/ScreenKit';

afterEach(cleanup);

describe('Action', () => {
  it('is a button that runs its action, and a link when given somewhere to go', () => {
    const run = vi.fn();
    render(<><Action onClick={run}>Add a name</Action><Action quiet href="/watchlist">See all</Action></>);
    fireEvent.click(screen.getByRole('button', { name: 'Add a name' }));
    expect(run).toHaveBeenCalledOnce();
    expect(screen.getByRole('link', { name: 'See all' }).getAttribute('href')).toBe('/watchlist');
  });

  it('has two looks only, both a full tap target', () => {
    render(<><Action>Save</Action><Action quiet>Cancel</Action></>);
    const [primary, quiet] = screen.getAllByRole('button');
    expect(primary.className).toContain('bg-blue');
    expect(quiet.className).not.toContain('bg-blue');
    for (const button of [primary, quiet]) expect(button.className).toContain('min-h-11');
  });

  it('cannot be pressed while disabled', () => {
    const run = vi.fn();
    render(<Action onClick={run} disabled>Save</Action>);
    fireEvent.click(screen.getByRole('button'));
    expect(run).not.toHaveBeenCalled();
  });
});

describe('HeadlineFigure', () => {
  it('shows the label, number, change and one muted line, in that order', () => {
    const { container } = render(<HeadlineFigure label="Price" value="$182.40" change="+1.2% today" tone="up" note="At the close, 12 Dec" />);
    expect([...container.querySelectorAll('p, span')].map((part) => part.textContent)).toEqual(['Price', '$182.40+1.2% today', '$182.40', '+1.2% today', 'At the close, 12 Dec']);
    expect(screen.getByText('+1.2% today').className).toContain('text-positive');
  });

  it('draws nothing for a change or note it was not given', () => {
    const { container } = render(<HeadlineFigure label="Score" value="-" />);
    expect(container.textContent).toBe('Score-');
  });
});

describe('PlainRow', () => {
  it('is a list item with the name, the value and an optional second line', () => {
    render(<ul><PlainRow name="NVDA" value="-3.1%" tone="down" second="Score fell 8 to 61" /><PlainRow name="ADBE" value="Unchanged" /></ul>);
    const rows = screen.getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual(['NVDA-3.1%Score fell 8 to 61', 'ADBEUnchanged']);
    expect(screen.getByText('-3.1%').className).toContain('text-negative-soft');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('opens its page when it has one', () => {
    render(<ul><PlainRow name="NVDA" value="61" href="/tickers/NVDA" /></ul>);
    expect(screen.getByRole('link', { name: /NVDA/ }).getAttribute('href')).toBe('/tickers/NVDA');
  });
});

describe('SourceLine', () => {
  it('is one line: the source, research not advice, and one link to how it works', () => {
    const { container } = render(<SourceLine source="Prices: Yahoo Finance, read 9:41pm" />);
    expect(container.querySelectorAll('p')).toHaveLength(1);
    expect(container.textContent?.replace(/\s/g, ' ')).toBe('Prices: Yahoo Finance, read 9:41pm · Research, not advice · How it works');
    expect(container.textContent).toContain('Research,\u00a0not\u00a0advice');
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('/account/how-it-works');
  });

  it('still says research, not advice with no source', () => {
    const { container } = render(<SourceLine linkLabel="How the score works" />);
    expect(container.textContent?.replace(/\s/g, ' ')).toBe('Research, not advice · How the score works');
  });
});
