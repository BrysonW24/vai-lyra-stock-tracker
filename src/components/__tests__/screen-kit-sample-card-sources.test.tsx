// @vitest-environment jsdom
/** Three kit pieces from ask-next-steps-v3.html: Sample beside a page title, the action card in Ask, an answer's sources. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActionCard, AnswerSources } from '@/components/ScreenKitCards';
import { PageHeader } from '@/components/ScreenKitForms';

afterEach(cleanup);

describe('a sample page says so beside its title', () => {
  it('puts Sample after the name, and leaves the name the page heading on its own', () => {
    const { container } = render(<PageHeader title="Portfolio" sub="Thursday 24 Dec" sample />);
    expect(screen.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeTruthy();
    const words = container.textContent ?? '';
    expect(words.indexOf('Sample')).toBeGreaterThan(words.indexOf('Portfolio'));
    expect(words.indexOf('Sample')).toBeLessThan(words.indexOf('Thursday'));
    expect(screen.getAllByText('Sample')).toHaveLength(1);
  });

  it('says it on the large title too, and nowhere unless the page asks', () => {
    const { unmount } = render(<PageHeader large title="Set up" sample />);
    expect(screen.getByText('Sample')).toBeTruthy();
    unmount();
    render(<><PageHeader title="Portfolio" /><PageHeader large title="Set up" /></>);
    expect(screen.queryByText('Sample')).toBeNull();
  });
});

describe('ActionCard', () => {
  const card = (extra: Partial<Parameters<typeof ActionCard>[0]> = {}) => (
    <ActionCard title="Set a price alert on NWR" line="Lyra tells you if it closes below US$78" action={{ label: 'Set alert', onClick: () => undefined }} onNotNow={() => undefined} {...extra} />
  );
  const main = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Set alert' });
  const notNow = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Not now' });

  it('says what it is and what will happen, then the main button, then Not now', () => {
    render(card());
    const region = screen.getByRole('region', { name: 'Set a price alert on NWR' });
    const words = region.textContent ?? '';
    const places = ['Set a price alert on NWR', 'Lyra tells you if it closes below US$78', 'Set alert', 'Not now'].map((part) => words.indexOf(part));
    expect(places[0]).toBeGreaterThanOrEqual(0);
    expect([...places].sort((a, b) => a - b)).toEqual(places);
  });

  it('does nothing until a button is tapped, and each button does only its own thing', () => {
    const onClick = vi.fn();
    const onNotNow = vi.fn();
    render(card({ action: { label: 'Set alert', onClick }, onNotNow }));
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(notNow());
    expect(onNotNow).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(main());
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onNotNow).toHaveBeenCalledTimes(1);
  });

  it('waits for the figures it needs, and Not now still works', () => {
    const onClick = vi.fn();
    render(card({ ready: false, action: { label: 'Set alert', onClick } }));
    expect(main().disabled).toBe(true);
    expect(notNow().disabled).toBe(false);
    fireEvent.click(main());
    expect(onClick).not.toHaveBeenCalled();
  });

  it('cannot be tapped twice while it saves, and keeps its words', () => {
    render(card({ running: true }));
    expect(main().disabled).toBe(true);
    expect(notNow().disabled).toBe(true);
    expect(screen.getByRole('region', { name: 'Set a price alert on NWR' }).getAttribute('aria-busy')).toBe('true');
  });

  it('holds a ticker row, typed figures and a last line, in that order round the words', () => {
    render(card({ name: <ul><li>NWR Northwind</li></ul>, children: <label>Shares<input /></label>, foot: 'You confirm.' }));
    const words = screen.getByRole('region', { name: 'Set a price alert on NWR' }).textContent ?? '';
    const places = ['NWR Northwind', 'Set a price alert on NWR', 'Shares', 'Set alert', 'Not now', 'You confirm.'].map((part) => words.indexOf(part));
    expect(places[0]).toBeGreaterThanOrEqual(0);
    expect([...places].sort((a, b) => a - b)).toEqual(places);
  });
});

describe('AnswerSources', () => {
  const sources = [{ of: 'Contract', from: 'an award record, 15 Dec' }, { of: 'Insider', from: 'a filing, 14 Oct', href: 'https://www.sec.gov/filing' }, { of: 'Price', from: 'Wed 23 Dec close' }];

  it('names each source with its date, one item each, in the order given', () => {
    render(<AnswerSources sources={sources} />);
    const items = within(screen.getByRole('list', { name: 'Where this came from' })).getAllByRole('listitem');
    expect(items.map((item) => (item.textContent ?? '').replace(/ ·$/, ''))).toEqual(['Contract: an award record, 15 Dec', 'Insider: a filing, 14 Oct', 'Price: Wed 23 Dec close']);
  });

  it('puts a dot between two sources and none after the last', () => {
    render(<AnswerSources sources={sources} />);
    expect(screen.getAllByRole('listitem').map((item) => (item.textContent ?? '').endsWith(' ·'))).toEqual([true, true, false]);
  });

  it('opens a source itself in a new tab, only where there is one to open', () => {
    render(<AnswerSources sources={sources} />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]?.textContent).toBe('Insider: a filing, 14 Oct');
    expect(links[0]?.getAttribute('href')).toBe('https://www.sec.gov/filing');
    expect(links[0]?.getAttribute('rel')).toContain('noopener');
  });

  it('draws nothing with no source, never an empty line', () => {
    const { container } = render(<AnswerSources sources={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
