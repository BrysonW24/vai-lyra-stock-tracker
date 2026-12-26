// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import connections from '../../../../lyra-harness/connections.json';
import { BOX, placesFor } from '@/components/world-links/LinksMap';
import { LinksPage } from '@/components/world-links/LinksPage';
import { NotReady } from '@/components/world-links/NotReady';
import { RoutePage, RoutesList } from '@/components/world-links/RouteViews';
import { linksOf } from '@/lib/world-links/links';
import { routesOf } from '@/lib/world-links/routes';
import { count, link, route } from '@/lib/world-links/__tests__/fixtures';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }), usePathname: () => '/world/links' }));
afterEach(cleanup);

const map = linksOf([
  link('FX07', 'CM01', 'no_link', -0.35),
  link('EQ17', 'CM01', 'linked', 0.62),
  link('CM04', 'CM01', 'linked', 0.76),
  link('VI04', 'CM01', 'not_steady', 0.52),
  link('EQ30', 'BD04', 'linked', -0.55, { apart: { now: true, a: 6.1, b: 0.3 } }),
]);
const star = () => screen.getByRole('list', { name: /^What .* moves with$/ });
const lines = (from: ParentNode) => [...from.querySelectorAll('[data-line]')].map((one) => one.getAttribute('data-line'));

describe('how they connect', () => {
  it('puts the strongest link first and draws no line where there is no link', () => {
    render(<LinksPage map={map} />);
    expect(within(star()).getAllByRole('button').map((one) => one.textContent)).toEqual(['PetrolStrong', 'US energyMedium', 'USD/CADNo link', 'Oil swingsNo link']);
    expect(lines(star().parentElement!)).toEqual(['together', 'together']);
    expect(screen.getAllByText('Oil and Oil swings: no link').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/steady/i);
  });

  it('moves a chart to the middle when it is pressed, one off the usual five too', () => {
    render(<LinksPage map={map} />);
    fireEvent.click(screen.getByRole('button', { name: /Show US energy$/ }));
    expect(star().getAttribute('aria-label')).toBe('What US energy moves with');
    expect(screen.getAllByRole('button', { name: 'US energy' }).some((one) => one.getAttribute('aria-pressed') === 'true')).toBe(true);
  });

  it('opens on the chart a link asked for, and says when its pair moved apart', () => {
    render(<LinksPage map={map} start="BD04" />);
    expect(within(star()).getByRole('button').textContent).toBe('US homesApart');
    expect(lines(star().parentElement!)).toEqual(['opposite']);
    expect(screen.getAllByRole('status')[0]!.textContent).toBe('US homes and US 10 year moved apart They usually lean opposite ways. 20 days: US homes +6.1%, US 10 year Up 0.30 points.');
  });

  it('says beside the chart which link is the opposite one', () => {
    render(<LinksPage map={linksOf([link('FX02', 'CM01', 'linked', -0.35), link('CM04', 'CM01', 'linked', 0.4)])} />);
    expect(within(star()).getAllByRole('button').map((one) => one.textContent)).toEqual(['PetrolLight', 'US dollarLightopposite']);
  });

  it('says 18 months is too few, and how many there are', () => {
    render(<LinksPage map={map} />);
    fireEvent.click(screen.getByRole('radio', { name: /^18\smths$/ }));
    expect(screen.getByText('Ten years holds only 6 separate stretches of 18 months, and Lyra needs 30.')).toBeTruthy();
    expect(screen.getByText(/^18 months ahead, on ten years to \w{3} \d{1,2} \w{3}$/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'See month instead' }));
    expect(screen.getByText(/^Since Dec 2016/)).toBeTruthy();
  });

  it('leaves only the pressed chart’s lines on the whole map, and brings all back', () => {
    render(<LinksPage map={map} />);
    const whole = screen.getByRole('button', { name: 'US homebuilders' }).parentElement!;
    expect(lines(whole)).toHaveLength(3);
    fireEvent.click(within(whole).getByRole('button', { name: 'US homebuilders' }));
    expect(lines(whole)).toEqual(['opposite']);
    fireEvent.click(within(whole).getByRole('button', { name: 'US homebuilders' }));
    expect(lines(whole)).toHaveLength(3);
  });

  it('gives every chart on the list its own spot, one added later too', () => {
    const ids = [...new Set(connections.links.flat())];
    const spots = [...placesFor([...ids, 'NEW1', 'NEW2']).values()].map(({ x, y }) => `${x} ${y}`);
    expect(new Set(spots).size).toBe(ids.length + 2);
  });
});

describe('the whole map', () => {
  /** Whether a straight line passes through a box, by cutting the line to the part inside each side. */
  const through = (from: number[], to: number[], middle: number[], half: number[]) => {
    let [start, end] = [0, 1];
    for (const at of [0, 1]) {
      const [gap, run] = [middle[at]! - from[at]!, to[at]! - from[at]!];
      if (run === 0 && Math.abs(gap) >= half[at]!) return false;
      if (run === 0) continue;
      const cuts = [(gap - half[at]!) / run, (gap + half[at]!) / run].sort((a, b) => a - b);
      [start, end] = [Math.max(start, cuts[0]!), Math.min(end, cuts[1]!)];
    }
    return start < end;
  };

  it.each([880, 1000, 1128])('never runs a line behind a chart it is not about, at %i wide', (width) => {
    const places = placesFor([...new Set(connections.links.flat())]);
    const spot = (id: string) => [(places.get(id)!.x * width) / 100, places.get(id)!.y];
    const half = [(BOX.wide * width) / 200, BOX.tall / 2];
    const wrong = connections.links.flatMap(([a, b]) => [...places.keys()].filter((id) => id !== a && id !== b && through(spot(a!), spot(b!), spot(id), half)).map((id) => `${a}-${b} behind ${id}`));
    expect(wrong).toEqual([]);
  });
});

describe('if this, then what', () => {
  const few = route('oil_up', [['FX02', 'down', count(10, 20, 49, 'too_few')], ['AU06', 'up', count(11, 20, 52, 'too_few')]], { cases: 20 });
  const enough = route('oil_up', [['FX02', 'down', count(20, 41, 50, 'no_better')], ['AU06', 'up', count(33, 41, 54, 'more')], ['CM04', 'up', count(9, 41, 53, 'less')]]);
  const one = (row: typeof few) => routesOf([row]).routes[0]!;

  it('lists each route with how many cases stand behind it, for the tab chosen', () => {
    render(<RoutesList routes={routesOf([few]).routes} />);
    const row = () => screen.getByRole('link', { name: /Oil jumps/ });
    expect(row().textContent).toContain('20: too few');
    expect(row().getAttribute('href')).toBe('/world/then/oil_up?ahead=week');
    fireEvent.click(screen.getByRole('radio', { name: /^18\smths$/ }));
    expect(row().textContent).toContain('2: too few');
  });

  it('shows the counts and no bar while there are too few', () => {
    render(<RoutePage route={one(few)} start="week" />);
    const steps = within(screen.getByRole('region', { name: 'What tended to follow' }));
    expect(steps.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Oil up 15% in 20 days20 times since Dec 2016', 'US dollarFell 10 of 20 · 5 daysToo few to say', 'ASX energyRose 11 of 20 · 5 daysToo few to say', 'RBA rateRose 5 of 9 · 6 monthsToo few to say',
    ]);
    expect(steps.queryByRole('img')).toBeNull();
    expect(document.body.textContent).not.toMatch(/tended to (rise|fall)|usual/);
  });

  const missing = { ...count(0, 0, null, 'too_few'), missing: true as const };
  const noTrigger = route('oil_up', [['FX02', 'down', missing]], { cases: 0, since: null, after_18_months: { chart: 'AU01', cases: [], missing: true } });
  const noLong = route('oil_up', [['FX02', 'down', count(10, 20, 49, 'too_few')]], { after_18_months: { chart: 'AU01', cases: [], missing: true } });

  it('says a route whose own chart was not read was not read, on the list and on its page', () => {
    render(<RoutesList routes={routesOf([noTrigger]).routes} />);
    const row = () => screen.getByRole('link', { name: /Oil jumps/ }).textContent;
    expect(row()).toMatch(/Not read(?! this)/);
    fireEvent.click(screen.getByRole('radio', { name: /^18\smths$/ }));
    expect(row()).toContain('Not read');
    expect(row()).not.toMatch(/\d/);
    cleanup();
    render(<RoutePage route={one(noTrigger)} start="week" />);
    expect(screen.getAllByRole('listitem')[0]!.textContent).toBe('Oil up 15% in 20 daysNot read this time');
    fireEvent.click(screen.getByRole('radio', { name: /^18\smths$/ }));
    expect(screen.getByRole('status').textContent).toBe('Not read this time Oil did not arrive in the last run.');
  });

  it('says so when only the 18 month chart was not read', () => {
    render(<RoutesList routes={routesOf([noLong]).routes} />);
    const row = () => screen.getByRole('link', { name: /Oil jumps/ }).textContent;
    expect(row()).toContain('20: too few');
    fireEvent.click(screen.getByRole('radio', { name: /^18\smths$/ }));
    expect(row()).toContain('Not read');
    cleanup();
    render(<RoutePage route={one(noLong)} start="long" />);
    expect(screen.getByRole('status').textContent).toBe('Not read this time ASX 200 did not arrive in the last run.');
  });

  it('says a step tended to follow only where the job found more than usual', () => {
    render(<RoutePage route={one(enough)} start="month" />);
    const said = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(said[1]).toBe('US dollarFell 20 of 41 · 20 daysNo better than usual');
    expect(said[2]).toBe('ASX energy tended to riseRose 33 of 41 · 20 days');
    expect(said[3]).toBe('PetrolRose 9 of 41 · 20 daysLess often than usual');
    expect(screen.getAllByRole('img')[1]!.getAttribute('aria-label')).toBe('80% of the time, against a usual 54%');
  });

  it('gives a case that ended where it began no colour and no plus', () => {
    render(<RoutePage route={one(route('oil_up', [], { after_18_months: { chart: 'AU01', cases: [{ from: '2019-07-12', end: 0.3, high: 7, low: -3 }, { from: '2021-02-01', end: -0.4, high: 7, low: -3 }] } }))} start="long" />);
    expect(within(screen.getByRole('region', { name: 'ASX 200, each past case' })).getAllByRole('listitem').map((item) => item.getAttribute('aria-label')!.split(', ')[0])).toEqual(['From Jul 2019: ended 0%', 'From Feb 2021: ended 0%']);
    expect(document.querySelector('.bg-positive, .bg-negative')).toBeNull();
  });

  it('draws each 18 month case and never an average', () => {
    render(<RoutePage route={one(few)} start="long" />);
    expect(screen.getByRole('listitem', { name: 'From Nov 2017: ended +5%, between -9% and +6%' })).toBeTruthy();
    expect(screen.getByRole('listitem', { name: 'From Jul 2019: ended -4%, between -32% and +7%' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('2 cases: too few to say So each one is drawn, with no average.');
  });
});

it('shows a failed read as a failure, never as nothing found', () => {
  render(<NotReady status="failed" />);
  expect(screen.getByRole('alert').textContent).toContain('This did not load');
});
