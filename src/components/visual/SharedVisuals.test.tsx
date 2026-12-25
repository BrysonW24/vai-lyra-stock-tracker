// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChangeList, EvidenceDrawer, LevelBar, PartOfWholeBar, PriceLine, ScoreBar, StateFrame } from './SharedVisuals';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }));
afterEach(cleanup);

describe('shared visual states and honest figures', () => {
  it('a stale figure has a date and a muted value; empty has a sentence and an action; loading has no old value', () => {
    const stale = render(<StateFrame title="Price" state={{ kind: 'stale', updatedAt: '2026-12-04T00:00:00Z' }}><span>$104</span></StateFrame>);
    expect(stale.container.querySelector('[data-mark="stale"]')).toBeTruthy();
    expect(screen.getByText(/Last read/).textContent).toContain('04/12/2026');
    expect(screen.getByText('$104').parentElement?.className).toContain('opacity-70');
    stale.unmount();
    const empty = render(<StateFrame title="Price" state={{ kind: 'empty', message: 'No price read.', action: { label: 'See source', href: '/source' } }}><span>$104</span></StateFrame>);
    expect(screen.queryByText('$104')).toBeNull();
    expect(screen.getByText('No price read.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See source' }).getAttribute('href')).toBe('/source');
    empty.unmount();
    render(<StateFrame title="Price" state={{ kind: 'loading' }}><span>$104</span></StateFrame>);
    expect(screen.getByRole('status').textContent).toContain('Loading price');
    expect(screen.queryByText('$104')).toBeNull();
  });

  it('the level bar never turns a neutral status green and says when a price is near or absent', () => {
    const near = render(<LevelBar current={104} level={100} currency="USD" asOf="11 Dec" />);
    expect(near.container.textContent).toContain('4.0% above your US$100.00 level');
    expect(near.container.querySelector('.text-accent')).toBeTruthy();
    near.unmount();
    render(<LevelBar current={null} level={100} currency="USD" asOf="11 Dec" />);
    expect(screen.getByText(/Set a level and read a price/)).toBeTruthy();
  });

  it('a price chart explains its nonzero axis and reveals the exact dated values as a table', () => {
    render(<PriceLine currency="USD" points={[{ date: '1 Nov', value: 100 }, { date: '11 Nov', value: 96 }, { date: '11 Dec', value: 95 }]} />);
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('not zero');
    expect(screen.getByText(/Down 5.0% over this period/)).toBeTruthy();
    fireEvent.click(screen.getByText('Show as table'));
    expect(screen.getAllByRole('row')).toHaveLength(4);
  });

  it('score and allocation explain thresholds, names, and missing values in words', () => {
    const score = render(<ScoreBar score={68} parts={[{ label: 'RSI', value: 60 }, { label: 'MACD histogram', value: 70 }, { label: 'Trend', value: 80 }, { label: 'Volume confirmation', value: 50 }, { label: 'Position vs low', value: 78 }]} />);
    expect(score.container.textContent).toContain('Watch 60');
    expect(score.container.textContent).toContain('Strong 75');
    expect(score.container.textContent).toContain('MACD histogram');
    score.unmount();
    const empty = render(<PartOfWholeBar currency="USD" parts={[]} />);
    expect(empty.container.textContent).toContain('No priced allocation in USD');
    empty.unmount();
    render(<PartOfWholeBar currency="USD" parts={[{ label: 'NVDA', value: 3 }, { label: 'AMD', value: 1 }]} />);
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('NVDA 75.0 percent');
  });

  it('changes use a sign, direction word and time; evidence includes its source and method', () => {
    render(<><ChangeList items={[{ name: 'AMD', changePct: -1.1, asOf: '11 Dec' }]} /><EvidenceDrawer source="Example source" sourceHref="/source" readAt="11 Dec" computation="Five scored parts" /></>);
    expect(screen.getByText('down')).toBeTruthy();
    expect(screen.getAllByText('11 Dec')).toHaveLength(2);
    fireEvent.click(screen.getByText('Source and method'));
    expect(screen.getByRole('link', { name: 'Example source' }).getAttribute('href')).toBe('/source');
    expect(screen.getByText(/Five scored parts/)).toBeTruthy();
  });
});
