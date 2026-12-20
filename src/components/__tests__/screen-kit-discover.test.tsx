// @vitest-environment jsdom
/**
 * The kit pieces for an opened name in Discover (Lyra-screens, worklists/Lyra-screens-wave3.md, 20 Dec):
 * a TickerRow that opens its own view (S5), factor meters (S2) and the score head (S3), as
 * explore-radar.html, explore-small-caps.html and explore-themes.html draw them; and the chip row that
 * stays on one line and scrolls sideways (S13).
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListCard, TickerRow } from '@/components/ScreenKit';
import { FactorCard, FactorMeters, ScoreHead } from '@/components/ScreenKitCards';
import { BackRow, Chips } from '@/components/ScreenKitForms';

vi.mock('next/navigation', () => ({ useRouter: () => ({ back: () => {}, push: () => {} }) }));

afterEach(cleanup);

const classes = (el: Element) => el.className.split(/\s+/);

describe('a TickerRow that opens its own view (S5)', () => {
  it('is one button over the row, with no link, and a tap calls onOpen', () => {
    const onOpen = vi.fn();
    render(
      <ListCard label="Names">
        <TickerRow symbol="NVDA" company="Nvidia · Semiconductors" score={88} onOpen={onOpen} />
      </ListCard>,
    );
    const row = screen.getByRole('button', { name: /NVDA/ });
    expect(row.textContent).toContain('Nvidia · Semiconductors');
    expect(row.getAttribute('type')).toBe('button');
    expect(classes(row)).toEqual(expect.arrayContaining(['w-full', 'text-left', 'min-h-[52px]']));
    expect(document.querySelector('a')).toBeNull();
    fireEvent.click(row);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('keeps the link for a row with an address', () => {
    render(
      <ListCard label="Names">
        <TickerRow symbol="CRWD" score={81} href="/tickers/CRWD" />
      </ListCard>,
    );
    expect(screen.getByRole('link').getAttribute('href')).toBe('/tickers/CRWD');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('marks the name open beside the list as current, in the blue tint, and only that one', () => {
    render(
      <ListCard label="Holdings">
        <TickerRow symbol="NVDA" onOpen={() => {}} current />
        <TickerRow symbol="AMD" onOpen={() => {}} />
      </ListCard>,
    );
    const [open, other] = screen.getAllByRole('button');
    expect(open.getAttribute('aria-current')).toBe('true');
    expect(classes(open)).toContain('bg-blue-tint');
    expect(classes(open)).not.toContain('hover:bg-panel');
    expect(other.hasAttribute('aria-current')).toBe(false);
    expect(classes(other)).toContain('hover:bg-panel');
  });
});

describe('a back row with its word (portfolio-holding.html)', () => {
  it('is one 44px control: the chevron in ink-2, then the word at 14px in ink-3, heard as Back to Portfolio', () => {
    const onBack = vi.fn();
    render(<BackRow label="Portfolio" onBack={onBack} />);
    const back = screen.getByRole('button', { name: 'Back to Portfolio' });
    expect(back.textContent).toBe('Back to Portfolio');
    expect(classes(back)).toEqual(expect.arrayContaining(['min-h-11', 'text-sub', 'text-ink-3', '-ml-[12px]', '-my-[4px]', 'w-fit']));
    const mark = back.firstElementChild!;
    expect(mark.getAttribute('aria-hidden')).toBe('true');
    expect(classes(mark)).toEqual(expect.arrayContaining(['h-11', 'w-11', 'text-ink-2']));
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('is a link when it goes to another page', () => {
    render(<BackRow label="Portfolio" href="/portfolio" />);
    expect(screen.getByRole('link', { name: 'Back to Portfolio' }).getAttribute('href')).toBe('/portfolio');
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('the score head (S3)', () => {
  it('draws the score at 34px bold with a 14px ink-3 line on its baseline', () => {
    const { container } = render(<ScoreHead value={88} line="Strong · up 6 since yesterday" />);
    const head = container.firstElementChild!;
    expect(classes(head)).toEqual(expect.arrayContaining(['flex', 'items-baseline', 'gap-x-[8px]']));
    expect(classes(head)).not.toContain('flex-wrap');
    expect(classes(screen.getByText('88'))).toEqual(expect.arrayContaining(['text-figure', 'font-bold', 'leading-none']));
    expect(classes(screen.getByText('Strong · up 6 since yesterday'))).toEqual(expect.arrayContaining(['text-sub', 'text-ink-3']));
  });
});

describe('factor meters (S2)', () => {
  const factors = [
    { name: 'Selling has eased', reading: 'RSI 44', share: 0.78 },
    { name: 'Crowding', reading: 'Low', share: 0.25 },
    { name: 'Price momentum', reading: 'Not measured', share: null },
  ];

  it('puts the name left and the reading right, with an 8px blue bar under them', () => {
    render(<FactorMeters label="Why it scored" factors={factors} />);
    const list = screen.getByRole('list', { name: 'Why it scored' });
    expect(classes(list)).toEqual(expect.arrayContaining(['grid', 'gap-[12px]']));
    const name = screen.getByText('Selling has eased');
    expect(classes(name)).toContain('font-semibold');
    const item = name.closest('li')!;
    const bar = item.querySelector('[aria-hidden]')!;
    expect(classes(bar)).toEqual(expect.arrayContaining(['h-[8px]', 'rounded-full', 'bg-well', 'mt-[6px]']));
    const fill = bar.firstElementChild as HTMLElement;
    expect(fill.style.width).toBe('78%');
    expect(classes(fill)).toContain('bg-blue');
  });

  it('says each bar in words, and draws a reading that runs the other way in the same blue', () => {
    render(<FactorMeters factors={factors} />);
    const items = screen.getAllByRole('listitem');
    expect(items[0].textContent).toBe('Selling has easedRSI 44, 78 of 100');
    expect(items[1].textContent).toBe('CrowdingLow, 25 of 100');
    expect(classes(items[1].querySelector('[aria-hidden] > span')!)).toContain('bg-blue');
  });

  it('draws a reading not measured with an empty bar and nothing more read out', () => {
    render(<FactorMeters factors={factors} />);
    const item = screen.getByText('Price momentum').closest('li')!;
    expect(item.textContent).toBe('Price momentumNot measured');
    expect(item.querySelector('[aria-hidden]')!.children).toHaveLength(0);
  });

  it('sits in one card under a title or a score head', () => {
    const { rerender } = render(<FactorCard title="How it scores" factors={factors} />);
    expect(screen.getByRole('region', { name: 'How it scores' }).querySelector('h2')?.textContent).toBe('How it scores');
    rerender(<FactorCard label="Why NVDA scored" head={{ value: 88, line: 'Strong' }} factors={factors} />);
    const card = screen.getByRole('region', { name: 'Why NVDA scored' });
    expect(card.querySelector('h2')).toBeNull();
    expect(card.textContent?.startsWith('88Strong')).toBe(true);
  });
});

describe('chips on one row (S13)', () => {
  const themes = ['All themes', 'Space', 'Power grid', 'Nuclear', 'Defence', 'Quantum', 'Fusion'].map((label) => ({ value: label.toLowerCase(), label }));

  function Row() {
    const [value, setValue] = useState('all themes');
    return <Chips label="Theme" value={value} onChange={setValue} options={themes} oneRow />;
  }

  it('stays on one line and scrolls sideways, with room for the focus ring', () => {
    render(<Row />);
    const row = screen.getByRole('group', { name: 'Theme' });
    expect(classes(row)).toEqual(expect.arrayContaining(['flex', 'overflow-x-auto', 'no-scrollbar', 'p-[4px]', '-m-[4px]']));
    expect(classes(row)).not.toContain('flex-wrap');
    for (const chip of screen.getAllByRole('button')) expect(classes(chip)).toEqual(expect.arrayContaining(['shrink-0', 'whitespace-nowrap', 'min-h-11']));
  });

  it('draws the chosen chip first and keeps focus on it after a choice', () => {
    render(<Row />);
    const fusion = screen.getByRole('button', { name: 'Fusion' });
    fusion.focus();
    fireEvent.click(fusion);
    const chips = screen.getAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual(['Fusion', 'All themes', 'Space', 'Power grid', 'Nuclear', 'Defence', 'Quantum']);
    expect(chips[0].getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(chips[0]);
    expect(screen.getByRole('group', { name: 'Theme' }).scrollLeft).toBe(0);
  });

  it('leaves the wrapping row as it was without it', () => {
    render(<Chips label="Show" value="space" onChange={() => {}} options={themes} />);
    const row = screen.getByRole('group', { name: 'Show' });
    expect(classes(row)).toContain('flex-wrap');
    expect(screen.getAllByRole('button')[0].textContent).toBe('All themes');
  });
});
