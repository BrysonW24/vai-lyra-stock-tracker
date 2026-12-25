// @vitest-environment jsdom
/** The pieces a redesigned screen is made of. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Briefcase } from 'lucide-react';
import { TickerLogo } from '@/components/TickerLogo';
import { Action, AppHeader, EmptyState, CompareTable, GroupLabel, HeadlineFigure, HeadlineRow, IconTile, kitLabelClass, ListCard, Notice, PlainRow, ScoreChip, ScoreMeter, SourceLine, Tag, TickerRow } from '@/components/ScreenKit';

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
    expect(primary.className).toContain('--lyra-brand-gradient');
    expect(quiet.className).not.toContain('gradient');
    for (const button of [primary, quiet]) expect(button.className).toContain('min-h-11');
  });

  it('is the kit button: 16px on the control radius, the quiet one a panel with a strong border and ink text', () => {
    render(<><Action>Save</Action><Action quiet>Cancel</Action></>);
    const [primary, quiet] = screen.getAllByRole('button');
    for (const button of [primary, quiet]) {
      expect(button.className).toContain('text-body');
      expect(button.className).toContain('rounded-control');
      expect(button.className).not.toMatch(/\btext-(xs|sm)\b/);
    }
    expect(primary.className).toContain('font-semibold');
    expect(quiet.className).toContain('bg-panel');
    expect(quiet.className).toContain('border-line-strong');
    expect(quiet.className).toContain('text-ink ');
    expect(quiet.className).toContain('font-medium');
  });

  it('has a 52px full-width block for the foot of a form, and a 44px wide', () => {
    render(<><Action block>Sign in</Action><Action wide quiet>Keep it</Action></>);
    const [block, wide] = screen.getAllByRole('button');
    expect(block.className).toContain('w-full');
    expect(block.className).toContain('min-h-[52px]');
    expect(block.className).not.toContain('min-h-11');
    expect(wide.className).toContain('w-full');
    expect(wide.className).toContain('min-h-11');
  });

  it('cannot be pressed while disabled', () => {
    const run = vi.fn();
    render(<Action onClick={run} disabled>Save</Action>);
    fireEvent.click(screen.getByRole('button'));
    expect(run).not.toHaveBeenCalled();
  });
});

describe('HeadlineFigure', () => {
  it('shows the label, number, change and one muted line, in that order, the change on its own line', () => {
    const { container } = render(<HeadlineFigure label="Price" value="$182.40" change="+1.2% today" tone="up" note="At the close, 12 Dec" />);
    const figure = container.firstElementChild as HTMLElement;
    expect([...figure.children].map((part) => part.textContent)).toEqual(['Price', '$182.40', '+1.2% today', 'At the close, 12 Dec']);
    expect(screen.getByText('+1.2% today').className).toContain('text-positive');
    expect(screen.getByText('+1.2% today').className).toContain('block');
  });

  it('draws the figure at 34px bold, as every render does', () => {
    render(<HeadlineFigure label="Total value" value="$10,078" />);
    const value = screen.getByText('$10,078');
    expect(value.className).toContain('text-figure');
    expect(value.className).toContain('font-bold');
    expect(value.className).toContain('tracking-[-0.02em]');
  });

  it('counts without a label, with a unit and tags, in spans only so it fits inside a button', () => {
    const { container } = render(
      <button type="button">
        <HeadlineFigure value="4" unit="watching" tags={<><Tag kind="caution">1 near your level</Tag> <Tag kind="good">1 strong</Tag></>} />
      </button>,
    );
    expect(screen.getByRole('button').textContent?.replace(/\s+/g, ' ')).toBe('4watching1 near your level 1 strong');
    expect(container.querySelector('button p, button div')).toBeNull();
    expect(screen.getByText('watching').className).toContain('text-body');
  });

  it('puts toned lines under the figure: the first at 16px, the rest at 14px, words muted, flat in ink', () => {
    render(
      <HeadlineFigure
        label="Total value"
        value="$10,078"
        lines={[
          { figure: '+$58 (+0.6%)', tone: 'up', words: 'today' },
          { figure: '+$892 (+9.7%)', tone: 'up', words: 'since you bought' },
          { figure: '$0 (0.0%)', words: 'this week' },
        ]}
      />,
    );
    const today = screen.getByText('+$58 (+0.6%)');
    expect(today.className).toContain('text-positive');
    expect(today.parentElement?.className).toContain('text-body');
    expect(screen.getByText('+$892 (+9.7%)').parentElement?.className).toContain('text-sub');
    expect(screen.getByText('today').className).toContain('text-ink-3');
    expect(screen.getByText('$0 (0.0%)').className).toContain('text-ink');
    expect(screen.getByText('$0 (0.0%)').className).not.toContain('text-ink-2');
  });

  it('draws nothing for a change or note it was not given', () => {
    const { container } = render(<HeadlineFigure label="Score" value="-" />);
    expect(container.textContent).toBe('Score-');
  });
});

describe('rows as the Watchlist and Portfolio renders draw them (K3, K4)', () => {
  it('tones the line under a holding value, keeping the value in ink', () => {
    render(<ul><TickerRow symbol="MSFT" value="$4,399" sub="+0.6% today" subTone="up" /></ul>);
    const value = screen.getByText('$4,399');
    expect(value.className).toContain('text-ink');
    expect(value.className).toContain('text-body');
    const move = screen.getByText('+0.6% today');
    expect(move.className).toContain('text-positive');
    expect(move.className).toContain('text-sub');
    expect(move.className).toContain('font-semibold');
    expect(screen.getByText('MSFT').className).toContain('text-body');
  });

  it('joins a watch row second line by spaces and ends it with a tag', () => {
    const { container } = render(
      <ul>
        <TickerRow
          symbol="MSFT"
          score={68}
          facts={[{ text: '$439.91', strong: true }, { text: '+0.6% today', tone: 'up' }]}
          factsJoin="space"
          factsTag={<Tag kind="caution">Near your level</Tag>}
        />
      </ul>,
    );
    const line = screen.getByText('Near your level').closest('p') as HTMLElement;
    expect(line.textContent).toBe('$439.91 +0.6% today Near your level');
    expect(container.textContent).not.toContain('·');
    expect(screen.getByText('+0.6% today').className).toContain('font-semibold');
    expect(screen.getByText('$439.91').className).toContain('text-body');
  });

  it('keeps the middle dot by default, and draws a tag alone as the second line', () => {
    render(<ul><TickerRow symbol="NVDA" facts={[{ text: 'score +12' }, { text: 'price -3.1%', tone: 'down' }]} /><TickerRow symbol="AMD" factsTag={<Tag>Held</Tag>} /></ul>);
    expect(screen.getByText('score +12').closest('p')?.textContent).toContain('·');
    expect(screen.getByText('Held').closest('p')).not.toBeNull();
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

describe('SourceLine in the screen\'s own words (Watchlist and Portfolio renders)', () => {
  it('drops the fixed disclaimer and follows a full stop with a space', () => {
    const { container } = render(<SourceLine words="Prices at the last close, Fri 11 Dec." />);
    expect(container.textContent).toBe('Prices at the last close, Fri 11 Dec. How it works');
    expect(container.textContent).not.toContain('advice');
  });

  it('joins words with no full stop by a middle dot', () => {
    const { container } = render(<SourceLine words="Prices at the last close, Fri 11 Dec" />);
    expect(container.textContent).toBe('Prices at the last close, Fri 11 Dec · How it works');
  });

  it('draws the link blue and keeps its underline, since the blue and the grey are the same lightness', () => {
    render(<SourceLine words="Scores update twice an hour." />);
    const link = screen.getByRole('link', { name: 'How it works' });
    expect(link.className).toContain('text-blue-info');
    expect(link.className).toContain('underline');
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
    const { container } = render(<SourceLine />);
    expect(container.textContent?.replace(/\s/g, ' ')).toBe('Research, not advice · How it works');
  });
});

describe('ScoreChip', () => {
  it('is green from 75, amber from 60, grey below, and says it is a score', () => {
    const { container } = render(<><ScoreChip score={78} /><ScoreChip score={61} /><ScoreChip score={34} /><ScoreChip score={null} /></>);
    const chips = [...container.querySelectorAll('span.inline-grid')];
    expect(chips.map((chip) => chip.textContent)).toEqual(['Score 78', 'Score 61', 'Score 34', 'Score -']);
    expect(chips.map((chip) => /text-(positive|accent|ink-2)/.exec(chip.className)?.[1])).toEqual(['positive', 'accent', 'ink-2', 'ink-2']);
  });
});

describe('TickerRow', () => {
  it('shows the symbol, the company and one value', () => {
    render(<ul><TickerRow symbol="NVDA" company="NVIDIA Corporation" value="$182.40" sub="+1.2%" tone="up" href="/tickers/NVDA" /></ul>);
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/tickers/NVDA');
    expect(link.textContent).toContain('NVDANVIDIA Corporation$182.40+1.2%');
  });

  it('shows the score chip in place of the value', () => {
    render(<ul><TickerRow symbol="ADBE" value="$1" score={78} /></ul>);
    expect(screen.getByRole('listitem').textContent).toContain('Score 78');
    expect(screen.queryByText('$1')).toBeNull();
  });
});

describe('Notice', () => {
  it('puts each sentence on its own line and announces trouble at once', () => {
    render(<><Notice headline="You are looking around." lines={['A free account keeps your setup.']} /><Notice kind="trouble" headline="Live data is unavailable right now." facts={['Last good read 9:41pm']} /></>);
    expect([...screen.getByRole('status').querySelectorAll('span')].map((line) => line.textContent?.replace(/\s/g, ' '))).toEqual(['You are looking around.', 'A free account keeps your setup.']);
    expect(screen.getByRole('alert').textContent).toContain('Last good read 9:41pm');
  });
});

describe('Tag and IconTile', () => {
  it('draws a label, and an icon hidden from screen readers', () => {
    const { container } = render(<><Tag kind="good">Held</Tag><IconTile icon={Briefcase} group="learn" /></>);
    expect(screen.getByText('Held').className).toContain('text-positive');
    expect(container.querySelector('[aria-hidden]')?.className).toContain('bg-teal-tint');
  });
});

describe('AppHeader', () => {
  it('has the mark, search ticker and account, and nothing else', () => {
    const search = vi.fn();
    render(<AppHeader onSearch={search} />);
    fireEvent.click(screen.getByRole('button', { name: 'Search ticker' }));
    expect(search).toHaveBeenCalledOnce();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/', '/account']);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});

describe('HeadlineRow and GroupLabel', () => {
  it('shows the whole headline to two lines, its source below, under a named group', () => {
    render(<><GroupLabel>Today</GroupLabel><ul><HeadlineRow title="Supplier lifts its outlook for next year after record orders" meta="Reuters · 2 hours ago" href="/news/1" /></ul></>);
    expect(screen.getByRole('heading', { name: 'Today' })).toBeTruthy();
    const link = screen.getByRole('link');
    expect(link.textContent).toBe('Supplier lifts its outlook for next year after record ordersReuters · 2 hours ago');
    expect(screen.getByText('Supplier lifts its outlook for next year after record orders').className).toContain('line-clamp-2');
  });

  it('keeps the whole small line when its list asks for it, as a deal ends in its date', () => {
    render(<ul><HeadlineRow title="US$48.2M to Example Orbital" meta="An agency with a long name · Monday 21 Dec" metaWraps /></ul>);
    expect(screen.getByText(/Monday 21 Dec$/).className).not.toContain('truncate');
  });

  it('draws the news row as ticker.html: 16px title, small source, a chevron when it opens, its line on the row (K4)', () => {
    render(
      <ul>
        <HeadlineRow title="Supplier lifts its outlook" meta="Reuters · 2 hours ago" href="/news/1" />
        <HeadlineRow title="Earnings date set" meta="The Verge · yesterday" />
      </ul>,
    );
    expect(screen.getByText('Supplier lifts its outlook').className).toBe('line-clamp-2 text-body font-semibold leading-[1.3] text-ink');
    expect(screen.getByText('Reuters · 2 hours ago').className).toBe('block truncate text-xs text-ink-3');
    const link = screen.getByRole('link');
    expect(link.className).toContain('flex min-h-[52px] items-center gap-[12px] py-[8px]');
    expect(link.querySelector('svg')?.getAttribute('class')).toContain('text-ink-3');
    expect(screen.getByText('Earnings date set').closest('div')?.querySelector('svg')).toBeNull();
    const rows = screen.getAllByRole('listitem');
    expect(rows[0].className).toBe('border-b border-line last:border-b-0');
    expect(rows[1].className).toBe('border-b border-line last:border-b-0');
  });

  it('runs its second action from outside the link, named for its own row', () => {
    const remove = vi.fn();
    const under = (title: string) => ({ label: 'Remove from this list', ariaLabel: `Remove from this list: ${title}`, onClick: () => remove(title) });
    render(
      <ul>
        <HeadlineRow title="Show the price" meta="#12" href="https://example.com/12" external under={under('Show the price')} />
        <HeadlineRow title="Add a dark mode" meta="#13" href="https://example.com/13" external under={under('Add a dark mode')} />
      </ul>,
    );
    const second = screen.getByRole('button', { name: 'Remove from this list: Add a dark mode' });
    expect(second.textContent).toBe('Remove from this list');
    expect(second.closest('a')).toBeNull();
    expect(second.closest('li')?.querySelector('a')?.textContent).toBe('Add a dark mode#13');
    fireEvent.click(second);
    expect(remove.mock.calls).toEqual([['Add a dark mode']]);
  });
});

describe('ListCard title (K1)', () => {
  it("draws a card's own title inside, 16px at 650, 16px in, and names the card by it", () => {
    render(
      <ListCard title="Your book">
        <PlainRow name="You hold 12 shares" value="+$220.80" />
      </ListCard>,
    );
    const title = screen.getByRole('heading', { name: 'Your book' });
    expect(title.className).toBe('-mx-4 px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink');
    expect(screen.getByRole('region', { name: 'Your book' })).toBeTruthy();
    expect(title.nextElementSibling?.tagName).toBe('UL');
  });

  it('draws a section name in small capitals inside the card, as Notifications does, and keeps a given label', () => {
    render(
      <ListCard title="Send to" titleLook="label" label="Where alerts go">
        <PlainRow name="This phone" value="On" />
      </ListCard>,
    );
    expect(screen.getByRole('heading', { name: 'Send to' }).className).toBe(`-mx-4 px-[16px] pb-[4px] pt-[12px] ${kitLabelClass}`);
    expect(screen.getByRole('region', { name: 'Where alerts go' })).toBeTruthy();
  });

  it('draws no title when none is given', () => {
    render(
      <ListCard>
        <PlainRow name="RSI" value="41" />
      </ListCard>,
    );
    expect(screen.queryByRole('heading')).toBeNull();
  });
});

describe('ScoreMeter (K6)', () => {
  it('fills an 8px track to the score in amber for Watch, with a 2px tick at the strong line', () => {
    render(<ScoreMeter score={61} />);
    const meter = screen.getByRole('img', { name: 'Score 61 of 100; strong setups start at 75' });
    expect(meter.className).toBe('relative mb-[6px] mt-[12px] h-[8px] rounded-full bg-track');
    const [fill, tick] = [...meter.children] as HTMLElement[];
    expect(fill.className).toBe('absolute inset-y-0 left-0 rounded-full bg-accent');
    expect(fill.style.width).toBe('61%');
    expect(tick.className).toBe('absolute -bottom-[4px] -top-[4px] w-[2px] bg-ink-2');
    expect(tick.style.left).toBe('75%');
  });

  it('turns green from the strong line, grey below the watch line, and draws only the tick when not scored', () => {
    const { rerender } = render(<ScoreMeter score={82} />);
    expect((screen.getByRole('img').firstElementChild as HTMLElement).className).toContain('bg-positive');
    rerender(<ScoreMeter score={41} />);
    expect((screen.getByRole('img').firstElementChild as HTMLElement).className).toContain('bg-ink-3');
    rerender(<ScoreMeter score={140} />);
    expect((screen.getByRole('img').firstElementChild as HTMLElement).style.width).toBe('100%');
    rerender(<ScoreMeter score={null} />);
    const meter = screen.getByRole('img', { name: 'Not scored yet; strong setups start at 75' });
    expect(meter.children).toHaveLength(1);
  });
});

describe('CompareTable', () => {
  const rows = [{ measure: 'Score', values: [{ text: '78', tone: 'up' as const }, { text: '61' }] }];

  it('is a table with a name to a column and a measure to a row', () => {
    render(<CompareTable caption="Two names compared" names={['NVDA', 'AMD']} rows={rows} />);
    expect(screen.getByRole('table', { name: 'Two names compared' })).toBeTruthy();
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['NVDA', 'AMD']);
    expect(screen.getByRole('rowheader').textContent).toBe('Score');
    expect(screen.getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['', '78', '61']);
  });

  it('stops at six names and shows a dash where a figure is missing', () => {
    render(<CompareTable caption="Seven names" names={['A', 'B', 'C', 'D', 'E', 'F', 'G']} rows={rows} />);
    expect(screen.getAllByRole('columnheader')).toHaveLength(6);
    expect(screen.getAllByRole('cell').slice(1).map((cell) => cell.textContent)).toEqual(['78', '61', '-', '-', '-', '-']);
  });
});

describe('rulings from the render review', () => {
  it('a score may carry its word: Strong from 75, Watch from 60, none below', () => {
    const { container } = render(<><ScoreChip score={78} word /><ScoreChip score={64} word /><ScoreChip score={55} word /></>);
    expect(container.textContent).toBe('Score 78StrongScore 64WatchScore 55');
  });

  it('without an icon, is a bold line, a muted line, a button and a link, as the renders draw it', () => {
    const { container } = render(
      <EmptyState line="No holdings yet." second="Add one to see what it is worth." action={<Action wide>Add holding</Action>} link={{ label: 'Import from a broker', href: '/holdings/import' }} />,
    );
    expect(container.textContent).toBe('No holdings yet.Add one to see what it is worth.Add holdingImport from a broker');
    expect(screen.getByText('No holdings yet.').className).toContain('text-title');
    expect(screen.getByText('No holdings yet.').className).toContain('font-bold');
    expect(screen.getByText('Add one to see what it is worth.').className).toContain('text-ink-3');
    expect(screen.getByRole('link', { name: 'Import from a broker' }).getAttribute('href')).toBe('/holdings/import');
    expect(screen.getByRole('link', { name: 'Import from a broker' }).className).toContain('min-h-11');
    expect(container.querySelector('[aria-hidden]')).toBeNull();
  });

  it('an empty state is one line and one button', () => {
    const { container } = render(<EmptyState icon={Briefcase} line="Nothing on your watchlist yet" action={<Action>Add a name</Action>} />);
    expect(container.textContent).toBe('Nothing on your watchlist yetAdd a name');
    expect(container.querySelector('h1, h2, h3')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('a wide action fills its row', () => {
    render(<Action wide>Save</Action>);
    expect(screen.getByRole('button').className).toContain('w-full');
  });
});

describe('the gaps the screen builds found (14 Dec)', () => {
  it('draws the headline label and the group label at 12px, never 11', () => {
    const { container } = render(<><HeadlineFigure label="Your book" value="$12,400" /><GroupLabel>Today</GroupLabel></>);
    expect(container.innerHTML).not.toContain('text-[11px]');
    expect(screen.getByText('Your book').className).toContain('text-xs');
    expect(screen.getByText('Your book').className).toContain('tracking-[0.08em]');
    expect(screen.getByRole('heading', { name: 'Today' }).className).toContain('text-xs');
  });

  it('gives a ticker row a second line of figures joined by a middle dot, with room below outside its link', () => {
    render(
      <ul>
        <TickerRow
          symbol="NVDA"
          company="NVIDIA Corporation"
          score={61}
          href="/tickers/NVDA"
          facts={[{ text: '$182.40', strong: true }, { text: '+1.2% today', tone: 'up' }, { text: 'Level $180.00' }]}
          below={<button type="button">More</button>}
        />
      </ul>,
    );
    const item = screen.getByRole('listitem');
    expect(item.textContent).toContain('$182.40·+1.2% today·Level $180.00');
    expect(screen.getByText('+1.2% today').className).toContain('text-positive');
    const link = screen.getByRole('link');
    expect(link.textContent).not.toContain('$182.40');
    expect(link.contains(screen.getByRole('button', { name: 'More' }))).toBe(false);
  });

  it('keeps a ticker row with no second line to the one line, with the line between rows on the row (15 Dec)', () => {
    render(<ul><TickerRow symbol="AAPL" value="$230.10" /></ul>);
    expect(screen.getByRole('listitem').className).toBe('border-b border-line last:border-b-0');
  });

  it('keeps the one-line row when below is false, as `open && <More />` gives when shut', () => {
    const open = false;
    render(<ul><TickerRow symbol="AAPL" value="$230.10" below={open && <button type="button">More</button>} /></ul>);
    expect(screen.getByRole('listitem').className).toBe('border-b border-line last:border-b-0');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('holds rows in a list card, and a menu row takes an icon tile and an arrow with no value', () => {
    const { container } = render(
      <ListCard label="Account">
        <PlainRow name="Notifications" second="Telegram and email" href="/settings/notifications" icon={Briefcase} chevron />
      </ListCard>,
    );
    expect(screen.getByRole('region', { name: 'Account' }).className).toContain('rounded-panel');
    expect(screen.getByRole('link').getAttribute('href')).toBe('/settings/notifications');
    expect(container.querySelectorAll('svg')).toHaveLength(2);
    expect(container.querySelector('.font-mono')).toBeNull();
  });

  it('sets a notice as the kit does: first line 16px, the rest 14px ink-2, dates 12px, card corners', () => {
    render(<Notice headline="Check your email." lines={['We sent a link to sam@example.com.']} facts={['Sent 9:41pm']} />);
    const note = screen.getByRole('status');
    expect(note.className).toContain('rounded-card');
    expect(note.className).toContain('text-sub');
    expect(note.className).toContain('text-ink-2');
    expect(screen.getByText('Check your email.').className).toContain('text-body');
    expect(screen.getByText('Check your email.').className).toContain('font-semibold');
    expect(screen.getByText('Sent 9:41pm').className).toContain('text-xs');
  });

  it('draws an icon row as the render does: 52px high, a 36px tile and a 16px name, with or without a second line', () => {
    render(
      <ListCard label="Account">
        <PlainRow name="Profile" href="/account/profile" icon={Briefcase} chevron />
        <PlainRow name="Notifications" second="Telegram and email" href="/settings/notifications" icon={Briefcase} chevron />
      </ListCard>,
    );
    for (const [link, name] of screen.getAllByRole('link').map((link, index) => [link, ['Profile', 'Notifications'][index]] as const)) {
      // By pixels: the root is 15px, so h-9 and text-base would paint 33.75px and 15px.
      expect(link.className).toContain('min-h-[52px]');
      expect(link.querySelector('span.h-\\[36px\\].w-\\[36px\\]')).not.toBeNull();
      expect(link.querySelector('span.h-7')).toBeNull();
      expect(screen.getByText(name).className).toContain('text-[16px]');
    }
  });

  it('keeps a row with no icon at 44px and a 14px name', () => {
    render(
      <ul>
        <PlainRow name="Cash" value="$10.00" />
      </ul>,
    );
    expect(screen.getByRole('listitem').firstElementChild?.className).toContain('min-h-11');
    expect(screen.getByText('Cash').className).toContain('text-sm');
  });

  it('has a good notice for something that worked', () => {
    render(<Notice kind="good" headline="Check your email." />);
    const note = screen.getByRole('status');
    expect(note.className).toContain('bg-positive-tint');
    expect(note.className).not.toContain('bg-blue-tint');
  });
});

describe('the token pass against the renders (15 Dec)', () => {
  it('fills the Research tile and the trouble notice with their own tints, and rounds the score chip at 8px', () => {
    const { container } = render(
      <>
        <IconTile icon={Briefcase} group="research" />
        <Notice kind="trouble" headline="Live data is unavailable right now." />
        <ScoreChip score={78} />
      </>,
    );
    const tile = container.querySelector('[aria-hidden]');
    expect(tile?.className).toContain('bg-pending-tint');
    expect(tile?.className).not.toContain('bg-pending/10');
    expect(screen.getByRole('alert').className).toContain('bg-negative-tint');
    expect(screen.getByText('78').className).toContain('rounded-[8px]');
  });

  it("rounds a row's 36px logo at 10px, as the renders draw .logo, and leaves other logos as they were", () => {
    const { container } = render(<ul><TickerRow symbol="NVDA" company="NVIDIA" value="$182.40" /></ul>);
    const logo = container.querySelector<HTMLElement>('[title="NVIDIA"]');
    expect(logo?.style.borderRadius).toBe('10px');
    expect(logo?.className).not.toMatch(/(^|\s)rounded(\s|$)/);
    cleanup();
    // The landing page draws TickerLogo without `drawn`: its corners must not move.
    const plain = render(<TickerLogo symbol="NVDA" companyName="NVIDIA" size={36} />);
    const old = plain.container.querySelector<HTMLElement>('[title="NVIDIA"]');
    expect(old?.style.borderRadius).toBe('');
    expect(old?.className).toMatch(/(^|\s)rounded(\s|$)/);
  });
});
