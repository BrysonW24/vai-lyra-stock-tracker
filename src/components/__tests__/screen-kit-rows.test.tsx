// @vitest-environment jsdom
/**
 * The Watchlist and Portfolio rows as their renders draw them (15 Dec): the row opens on a tap with the
 * ticker still a link to the name page (K1), the score drawn top right but read after the figures and
 * the level (K2), the alert bell outside the link (K11), the short level bar (K5) and the alerts line
 * (K12), with the pieces that fill the opened area.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AlertBell, AlertsLine, KeyValueLine, RowActions, ScoreChip, Tag, TextAction, TickerRow } from '@/components/ScreenKit';
import { LevelBar } from '@/components/visual/SharedVisuals';

afterEach(cleanup);

const watchRow = (onBell: () => void = () => undefined) =>
  render(
    <ul>
      <TickerRow
        symbol="MSFT"
        company="Microsoft · Software"
        href="/tickers/MSFT"
        prefetch={false}
        score={68}
        word="inside"
        facts={[{ text: '$439.91', strong: true }, { text: '+0.6% today', tone: 'up' }]}
        factsJoin="space"
        factsTag={<Tag kind="caution">Near your level</Tag>}
        below={<LevelBar short current={439.91} level={430} currency="USD" asOf="11 Dec" distance={2.3} />}
        bell={<AlertBell on label="Alerts on for MSFT" onClick={onBell} />}
        opened={<KeyValueLine label="RSI" value="48" />}
      />
    </ul>,
  );

describe('a row that opens on a tap (K1)', () => {
  it('opens the area under it from a button over the row, and keeps the ticker a link to the name page', () => {
    watchRow();
    const open = screen.getByRole('button', { name: 'MSFT details' });
    const area = document.getElementById(open.getAttribute('aria-controls') ?? '');
    expect(open.getAttribute('aria-expanded')).toBe('false');
    expect(area?.hidden).toBe(true);
    fireEvent.click(open);
    expect(open.getAttribute('aria-expanded')).toBe('true');
    expect(area?.hidden).toBe(false);
    expect(area?.textContent).toContain('RSI48');
    const ticker = screen.getByRole('link', { name: 'MSFT' });
    expect(ticker.getAttribute('href')).toBe('/tickers/MSFT');
    expect(ticker.className).toContain('z-10');
    fireEvent.click(open);
    expect(area?.hidden).toBe(true);
  });

  it('gives the level bar its own 10px and leaves the slot under the row without a margin', () => {
    const { container } = watchRow();
    const level = container.querySelector('[aria-label*="percent above"]') as HTMLElement;
    expect(level.className).toContain('mt-[10px]');
    expect(level.parentElement?.className).not.toMatch(/\bmt-/);
  });

  it('shows no More word, and leaves a row without opened or bell as it was', () => {
    const { container } = watchRow();
    expect(container.textContent).not.toMatch(/\bMore\b/);
    cleanup();
    render(<ul><TickerRow symbol="AMD" href="/tickers/AMD" value="$420.28" /></ul>);
    expect(screen.getByRole('link').textContent).toContain('$420.28');
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('the arrow on a row that opens something', () => {
  const arrow = (row: ReactElement) => render(<ul>{row}</ul>).container.querySelector('svg.lucide-chevron-right');

  it('ends a row with nothing at its right end, whether it is a link or a button', () => {
    for (const row of [
      <TickerRow key="link" symbol="VRT" company="Vertiv" href="/tickers/VRT" />,
      <TickerRow key="button" symbol="BKSY" company="BlackSky Technology" onOpen={() => undefined} />,
    ]) {
      const mark = arrow(row);
      expect(mark?.getAttribute('aria-hidden')).toBe('true');
      expect(mark?.getAttribute('width')).toBe('16');
      expect(mark?.closest('a, button')?.lastElementChild).toBe(mark);
    }
  });

  it('is left off beside a value or a score, on a row that opens nothing, and beside the bell', () => {
    for (const row of [
      <TickerRow key="value" symbol="NVDA" value="$127.53" href="/tickers/NVDA" />,
      <TickerRow key="score" symbol="NVDA" score={88} onOpen={() => undefined} />,
      <TickerRow key="no score" symbol="NVDA" score={null} href="/tickers/NVDA" />,
      <TickerRow key="still" symbol="NVDA" company="Nvidia" />,
      <TickerRow key="bell" symbol="NVDA" onOpen={() => undefined} bell={<AlertBell on label="Alerts on for NVDA" onClick={() => undefined} />} />,
    ]) expect(arrow(row), String(row.key)).toBeNull();
  });
});

describe('a row that opens its own view, with a bell', () => {
  const holding = (onOpen: () => void, onBell: () => void, openLabel?: string) =>
    render(
      <ul>
        <TickerRow symbol="NVDA" company="Nvidia" value="$2,551" onOpen={onOpen} openLabel={openLabel} bell={<AlertBell on label="Alerts on for NVDA" onClick={onBell} />} />
      </ul>,
    );

  it('opens from anywhere on the row, and the bell keeps its own tap', () => {
    const open = vi.fn();
    const bell = vi.fn();
    const { container } = holding(open, bell);
    const row = screen.getByRole('button', { name: 'NVDA details' });
    expect(row.className).toContain('absolute inset-0');
    expect(row.closest('li')?.className).toContain('relative');
    // It opens a view of its own, so it does not say it is open or shut.
    expect(row.hasAttribute('aria-expanded')).toBe(false);
    expect(container.querySelector('a')).toBeNull();
    fireEvent.click(row);
    expect(open).toHaveBeenCalledOnce();
    expect(bell).not.toHaveBeenCalled();
    const alerts = screen.getByRole('button', { name: 'Alerts on for NVDA' });
    expect(row.contains(alerts)).toBe(false);
    expect(alerts.parentElement?.className).toContain('z-10');
    fireEvent.click(alerts);
    expect(bell).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledOnce();
  });

  it('is the same button a row that opens in place has', () => {
    holding(() => undefined, () => undefined, 'Open Nvidia');
    const own = screen.getByRole('button', { name: 'Open Nvidia' }).className;
    cleanup();
    watchRow();
    expect(screen.getByRole('button', { name: 'MSFT details' }).className).toBe(own);
  });
});

describe('the score drawn top right but read last (K2)', () => {
  it('reads the figures and the level before the score, with the chip placed in the head', () => {
    const { container } = watchRow();
    const text = container.textContent ?? '';
    expect(text.indexOf('$439.91')).toBeLessThan(text.indexOf('Score '));
    expect(text.indexOf('above your')).toBeLessThan(text.indexOf('Score '));
    const chip = [...container.querySelectorAll('span.sr-only')].find((node) => node.textContent === 'Score ')?.parentElement;
    expect(chip?.parentElement?.className).toContain('col-start-3 row-start-1');
    expect(chip?.textContent).toBe('Score 68Watch');
  });

  it("keeps a holding's value with its name, before the line under it", () => {
    const { container } = render(
      <ul>
        <TickerRow symbol="NVDA" value="$2,551" sub="+1.6% today" subTone="up" href="/tickers/NVDA" below={<p>25% of book</p>} opened={<p>Paid $2,404</p>} />
      </ul>,
    );
    const text = container.textContent ?? '';
    expect(text.indexOf('$2,551')).toBeLessThan(text.indexOf('25% of book'));
  });
});

describe('the alert bell (K11)', () => {
  it('sits outside the ticker link, opens the alert sheet, and is filled only when alerts are on', () => {
    const tap = vi.fn();
    watchRow(tap);
    const bell = screen.getByRole('button', { name: 'Alerts on for MSFT' });
    expect(bell.getAttribute('aria-haspopup')).toBe('dialog');
    expect(bell.closest('a')).toBeNull();
    expect(bell.parentElement?.className).toContain('z-10');
    expect(bell.className).toContain('h-11');
    expect(bell.className).toContain('text-blue-info');
    expect(bell.querySelector('svg')?.getAttribute('fill')).toBe('currentColor');
    fireEvent.click(bell);
    expect(tap).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'MSFT details' }).getAttribute('aria-expanded')).toBe('false');
    cleanup();
    render(<AlertBell on={false} label="Alerts off for AMD" onClick={() => undefined} />);
    const off = screen.getByRole('button', { name: 'Alerts off for AMD' });
    expect(off.className).toContain('text-ink-3');
    expect(off.querySelector('svg')?.getAttribute('fill')).toBe('none');
  });
});

describe('the short level bar (K5)', () => {
  it('says how far the price sits from the level in one line, with no price or date, and keeps the full label', () => {
    const { container } = render(<LevelBar short current={439.91} level={430} currency="USD" asOf="11 Dec" distance={2.3} />);
    const line = container.querySelector('p');
    expect(line?.textContent).toBe('2% above your US$430 level');
    expect(line?.querySelector('b')?.textContent).toBe('2% above');
    expect(line?.className).toContain('text-ink-2');
    expect((container.firstElementChild as HTMLElement).className).toContain('mt-[10px]');
    expect(container.firstElementChild?.getAttribute('aria-label')).toBe('US$439.91 is 2.3 percent above your US$430.00 level, as of 11 Dec');
  });

  it('keeps cents on a level that has them, a decimal under 1%, and says At where they meet', () => {
    const near = render(<LevelBar short current={12.4} level={12.5} currency="USD" asOf="11 Dec" distance={-0.8} />);
    expect(near.container.querySelector('p')?.textContent).toBe('0.8% below your US$12.50 level');
    cleanup();
    const at = render(<LevelBar short current={150} level={150} currency="USD" asOf="11 Dec" distance={0} />);
    expect(at.container.querySelector('p')?.textContent).toBe('At your US$150 level');
  });
});

describe('the alerts line (K12)', () => {
  it('says how many names have alerts on with one action at its end, or one line on Solo', () => {
    const all = vi.fn();
    render(<AlertsLine line="Alerts on for 3 of 4" action={{ label: 'Alert me on all', onClick: all }} />);
    expect(screen.getByText('Alerts on for 3 of 4')).toBeTruthy();
    const go = screen.getByRole('button', { name: 'Alert me on all' });
    expect(go.className).toContain('min-h-11');
    expect(go.className).toContain('text-blue-info');
    fireEvent.click(go);
    expect(all).toHaveBeenCalledOnce();
    cleanup();
    const solo = render(<AlertsLine line="Alerts need an account." />);
    expect(solo.container.textContent).toBe('Alerts need an account.');
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('the opened area pieces and the chip word', () => {
  it('lines up a label and its value, and puts Remove in the softer red', () => {
    render(
      <>
        <KeyValueLine label="You hold" value="20 at $120.20" />
        <RowActions>
          <TextAction label="Edit" onClick={() => undefined} />
          <TextAction label="Remove" danger onClick={() => undefined} />
        </RowActions>
      </>,
    );
    expect(screen.getByText('20 at $120.20').tagName).toBe('B');
    expect(screen.getByText('You hold').className).toContain('text-ink-3');
    const edit = screen.getByRole('button', { name: 'Edit' });
    expect(edit.className).toContain('text-blue-info');
    expect(edit.className).toContain('min-h-11');
    expect(edit.parentElement?.className).toContain('[&>*]:-my-[8px]');
    expect(screen.getByRole('button', { name: 'Remove' }).className).toContain('text-negative-soft');
  });

  it('draws the word inside the chip for Watchlist and beside it for Home, and none under the watch line', () => {
    const { container } = render(
      <>
        <ScoreChip score={78} word="inside" />
        <ScoreChip score={78} word />
        <ScoreChip score={55} word="inside" />
      </>,
    );
    const chips = [...container.querySelectorAll('span.sr-only')].map((node) => node.parentElement);
    expect(chips[0]?.textContent).toBe('Score 78Strong');
    expect(chips[0]?.className).toContain('h-[28px]');
    expect(chips[1]?.textContent).toBe('Score 78');
    expect(chips[1]?.parentElement?.textContent).toBe('Score 78Strong');
    expect(chips[2]?.textContent).toBe('Score 55');
  });
});
