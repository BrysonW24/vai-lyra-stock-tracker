// @vitest-environment jsdom
/**
 * "How Lyra's AI works": the map, what it can do, one part opened, and what has to be built first, as
 * ecosystem-v2.html and capabilities-v2.html draw them. Counts are added up from the list, a switch that
 * is off shows as off, and a time that can't be read is said, never guessed.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { contextOf, loadAskCases } from '@/lib/ai/eval/ask-cases';
import askTest from '@/lib/ai/system-map/ask-test.json';
import { writtenDay } from '@/lib/local-day';
import { CAN_DO, PARTS, allItems, countOf } from '@/lib/ai/system-map/parts';

const reads = vi.hoisted(() => ({ scan: vi.fn(), market: vi.fn(), briefing: vi.fn() }));
vi.mock('next/link', () => ({ default: ({ href, children, prefetch: _prefetch, ...props }: { href: string; children: ReactNode; prefetch?: boolean }) => <a href={href} {...props}>{children}</a> }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('not found'); }, useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children, publicPage }: { children: ReactNode; publicPage?: boolean }) => <div data-public={String(publicPage)}>{children}</div> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ mode: 'supabase', signals: [], portfolio: [], watchlist: [], tickers: [] }) }));
vi.mock('@/app/api/health/scanner', () => ({ readScannerHealth: reads.scan }));
vi.mock('@/lib/updates/last-read', () => ({ latestReadForPage: reads.market }));
vi.mock('@/lib/briefing-live', () => ({ readLatestBriefing: reads.briefing }));
vi.mock('@/lib/updates/store', () => ({ updatesAvailable: () => true }));

/** Draws a page whose own parts are async: each is awaited before the render. */
async function settle(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(settle));
  if (!node || typeof node !== 'object' || !('props' in node)) return node;
  const element = node as ReactElement<{ children?: ReactNode }>;
  if (typeof element.type === 'function' && element.type.constructor.name === 'AsyncFunction') {
    return settle(await (element.type as (props: unknown) => Promise<ReactNode>)(element.props));
  }
  if (element.props.children === undefined) return element;
  const { cloneElement } = await import('react');
  const children = await settle(element.props.children);
  return Array.isArray(children) ? cloneElement(element, {}, ...children) : cloneElement(element, {}, children);
}
const draw = async (page: ReactNode | Promise<ReactNode>) => render(<>{await settle(await page)}</>);

beforeEach(() => {
  vi.stubEnv('GROQ_API_KEY', 'test');
  vi.stubEnv('CLOUDFLARE_AI_TOKEN', 'test');
  vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'test');
  vi.stubEnv('LYRA_FREE_POOL', '');
  for (const name of ['ACCOUNT_READS_ENABLED', 'CUES_ENABLED', 'NOTICED_INTERESTS_ENABLED']) vi.stubEnv(name, '');
  reads.scan.mockResolvedValue({ status: 'ok', completedAt: '2026-12-24T21:20:00Z' });
  reads.market.mockResolvedValue({ read: { publishedAt: '2026-12-24T21:37:00Z' }, figures: null });
  reads.briefing.mockResolvedValue({ status: 'stored', briefing: { date: '2026-12-24', items: [] } });
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.resetModules(); vi.clearAllMocks(); });

const map = async () => draw((await import('@/app/transparency/page')).default());
const part = async (group: string, item: string) => draw((await import('@/app/transparency/parts/[group]/[item]/page')).default({ params: Promise.resolve({ group, item }) }));
const can = async (group: string, item: string) => draw((await import('@/app/transparency/can-do/[group]/[item]/page')).default({ params: Promise.resolve({ group, item }) }));

describe('the map', () => {
  it('is public, has one heading, and adds its counts up from the list', async () => {
    const { container } = await map();
    expect(container.querySelector('[data-public="true"]')).not.toBeNull();
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(["How Lyra's AI works"]);
    const { partsNow } = await import('@/lib/ai/system-map/now');
    const count = countOf(allItems(partsNow()));
    const key = screen.getByRole('list', { name: 'Key' });
    expect(within(key).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      `Working ${count.working}`, `Not built yet ${count.planned}`, `Partly there ${count.partly}`, `Built, switched off ${count.off}`,
    ]);
    // The free models are in it, four of them ahead of Lyra's own small one and the reader's key.
    expect(partsNow().find((group) => group.id === 'models')!.items.map((item) => item.name)).toEqual(['Gemma 4', 'Qwen 3.8', 'gpt-oss 120B', 'gpt-oss 20B', 'Small Gemma', 'Your key']);
  });

  it('gives every box and group somewhere to go, on a laptop and on a phone', async () => {
    const { container } = await map();
    const hrefs = (root: Element) => Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href')!);
    const phone = hrefs(container.querySelector('[data-map="phone"]')!);
    expect(phone).toEqual(PARTS.map((group) => `/transparency/parts/${group.id}`));
    const wide = hrefs(container.querySelector('[data-map="wide"]')!);
    for (const group of PARTS) {
      expect(wide).toContain(`/transparency/parts/${group.id}`);
      for (const item of group.items.filter((one) => one.later)) expect(wide).toContain(`/transparency/parts/${group.id}/${item.id}`);
    }
    expect(hrefs(screen.getByRole('region', { name: 'More about the AI' }))).toEqual(
      ['can-do', 'routes', 'models', 'limits', 'tests', 'built-first', 'rules'].map((page) => `/transparency/${page}`),
    );
  });

  it('says a failing check at the top, as the rules page does', async () => {
    vi.doMock('@/lib/ai/system-card', async (importOriginal) => {
      const real = await importOriginal<typeof import('@/lib/ai/system-card')>();
      return { ...real, buildAiSystemCard: () => { const card = real.buildAiSystemCard(); return { ...card, evaluations: { ...card.evaluations, safetyGate: { total: 10, passed: 9, ok: false } } }; } };
    });
    await map();
    expect(screen.getByRole('alert').textContent).toMatch(/A\s+safety\s+check\s+is\s+failing\./);
    vi.doUnmock('@/lib/ai/system-card');
  });
});

describe('a switch', () => {
  it('shows a part as off until its switch is on, then as working', async () => {
    await part('night', 'telegram-reads');
    expect(screen.getByRole('region', { name: 'Today' }).textContent).toContain('Built, switched off');
    expect(screen.getByText('It is switched off, so it does nothing today.')).toBeTruthy();
    cleanup();
    vi.stubEnv('ACCOUNT_READS_ENABLED', '1');
    await part('night', 'telegram-reads');
    expect(screen.getByRole('region', { name: 'Today' }).textContent).toContain('Working');
    expect(document.body.textContent).not.toContain('switched off');
  });

  it('shows a free model with no key as off, never as working', async () => {
    const withKeys = (await import('@/lib/ai/system-map/now')).modelItems();
    expect(withKeys.map((item) => item.state)).toEqual(['working', 'working', 'working', 'working']);
    expect(withKeys[0]!.today).toContain('Asked first in the app.');
    vi.stubEnv('CLOUDFLARE_AI_TOKEN', '');
    const { modelItems } = await import('@/lib/ai/system-map/now');
    expect(modelItems()[0]!.today.join(' ')).not.toContain('Asked');
    expect(modelItems()[1]!.today).toContain('Asked first in the app.');
    expect(modelItems().map((item) => [item.name, item.state])).toEqual([['Gemma 4', 'off'], ['Qwen 3.8', 'working'], ['gpt-oss 120B', 'working'], ['gpt-oss 20B', 'working']]);
  });
});

describe('one part opened', () => {
  it('says what is not built yet, and what it needs first, never that it works', async () => {
    await can('warn', 'bad-press');
    const today = screen.getByRole('region', { name: 'Today' });
    expect(today.textContent).toContain('Not built yet');
    expect(today.textContent).toContain('What it would do');
    expect(today.textContent).not.toContain('Working');
    expect(within(screen.getByRole('region', { name: 'Built first' })).getByText('Stories matched to names')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Back/ }).getAttribute('href')).toBe('/transparency/can-do/warn');
  });

  it('shows the stored times in Sydney', async () => {
    await part('reads', 'prices-scores');
    expect(screen.getByRole('region', { name: 'Last scan finished' }).textContent).toContain('8:20am, 25 Dec, Sydney time');
    cleanup();
    await part('night', 'evening-news');
    expect(screen.getByRole('region', { name: 'Last one written' }).textContent).toContain('24 Dec 2026');
  });

  it("says it couldn't check when a stored time can't be read, whatever way it fails", async () => {
    reads.scan.mockResolvedValue({ status: 'failed', completedAt: null });
    reads.market.mockResolvedValue({ read: { publishedAt: '2026-12-20T21:37:00Z' }, figures: null, failed: { lastGoodAt: '2026-12-20T21:40:00Z' } });
    reads.briefing.mockRejectedValue(new Error('down'));
    for (const [group, item] of [['reads', 'prices-scores'], ['night', 'market-read'], ['night', 'evening-news']] as const) {
      await part(group, item);
      expect(screen.getByText("Couldn't check just now")).toBeTruthy();
      cleanup();
    }
  });

  it('is not found under the wrong group, or when there is no such part', async () => {
    await expect(part('reads', 'telegram-reads')).rejects.toThrow('not found');
    await expect(can('warn', 'nope')).rejects.toThrow('not found');
  });
});

describe('what it can do, and what comes first', () => {
  it('counts what works today, and gives every one a page', async () => {
    const { container } = await draw((await import('@/app/transparency/can-do/page')).default());
    const { canDoNow } = await import('@/lib/ai/system-map/now');
    const items = allItems(canDoNow());
    expect(screen.getByRole('region', { name: 'Working today' }).textContent).toContain(`${countOf(items).working} of ${items.length}`);
    const wide = Array.from(container.querySelectorAll('[data-can-do="wide"] a')).map((a) => a.getAttribute('href'));
    expect(wide.sort()).toEqual(CAN_DO.flatMap((group) => group.items.map((item) => `/transparency/can-do/${group.id}/${item.id}`)).sort());
    expect(container.querySelectorAll('[data-can-do="phone"] a')).toHaveLength(CAN_DO.length);
  });

  it('lists what each thing to build opens up', async () => {
    const { container } = await draw((await import('@/app/transparency/built-first/page')).default());
    const needs = allItems(CAN_DO).filter((item) => item.first);
    expect(container.querySelectorAll('a[href^="/transparency/can-do/"]')).toHaveLength(needs.length);
    // The one thing the queue opens up is a step of a route.
    expect(screen.getByRole('link', { name: 'Finish it later, not built yet' }).getAttribute('href')).toBe('/transparency/routes/model-fails');
  });
});

const route = async (id: string) => draw((await import('@/app/transparency/routes/[route]/page')).default({ params: Promise.resolve({ route: id }) }));

describe('the routes', () => {
  it('lists what runs today apart from what is not built, and each row opens its route', async () => {
    await draw((await import('@/app/transparency/routes/page')).default());
    const links = (name: string) => within(screen.getByRole('region', { name })).getAllByRole('link').map((a) => a.getAttribute('href'));
    const { ROUTES } = await import('@/lib/ai/system-map/routes');
    const at = (planned: boolean) => ROUTES.filter((one) => (one.state === 'planned') === planned).map((one) => `/transparency/routes/${one.id}`);
    expect(ROUTES).toHaveLength(13);
    expect(links('Running today')).toEqual(at(false));
    expect(links('Not built yet')).toEqual(at(true));
    // The count is added up from the list: what works today, out of what is drawn.
    const ask = ROUTES.find((one) => one.id === 'ask')!;
    const row = screen.getByRole('link', { name: 'A question in Ask' }).closest('li')!;
    expect(row.textContent).toContain(`${ask.steps.filter((step) => !step.coming).length} of ${ask.steps.length} steps work`);
  });

  it('says in words what is partial beside a half dot, and names every picture in the key', async () => {
    await draw((await import('@/app/transparency/routes/page')).default());
    const row = screen.getByRole('link', { name: 'A question on Telegram' }).closest('li')!;
    expect(row.textContent).toContain('Invited people only');
    const key = within(screen.getByRole('list', { name: 'Key' })).getAllByRole('listitem').map((one) => one.textContent);
    expect(key).toEqual(['You', 'A clock', 'Plain code', 'Reads', 'A model', 'A check', 'The end', 'Not built yet']);
  });

  it('says what happens at a step when its picture is pressed, one step at a time', async () => {
    await draw((await import('@/app/transparency/routes/page')).default());
    const press = (name: string) => fireEvent.click(screen.getAllByRole('button', { name })[0]!);
    press('Step 4, plain code: Can code do this alone?');
    expect(screen.getByText('Yes: answered with no model')).toBeTruthy();
    press('Step 7, a model: Chooses a picture, not built yet');
    expect(screen.queryByText('Yes: answered with no model')).toBeNull();
    expect(screen.getByText('From a short list')).toBeTruthy();
    press('Step 7, a model: Chooses a picture, not built yet');
    expect(screen.queryByText('From a short list')).toBeNull();
  });

  it('gives every step a line, and marks the ones not built in words as well as by look', async () => {
    const { container } = await route('ask');
    const { ROUTES } = await import('@/lib/ai/system-map/routes');
    const steps = ROUTES.find((one) => one.id === 'ask')!.steps;
    const coming = steps.filter((step) => step.coming).length;
    for (const step of steps) expect(screen.getByText(step.line)).toBeTruthy();
    expect(container.querySelectorAll('ol [data-quiet]')).toHaveLength(coming);
    expect(screen.getAllByText('Not built yet')).toHaveLength(coming);
    cleanup();
    await route('press');
    expect(within(screen.getByRole('region', { name: 'Today' })).getByText('Not built yet')).toBeTruthy();
    expect(screen.getByText('This is how it would go.')).toBeTruthy();
    await expect(route('nope')).rejects.toThrow('not found');
  });

  it('asks only the models in use, in their live order', async () => {
    vi.stubEnv('LYRA_FREE_POOL', 'groq:openai/gpt-oss-20b,cloudflare:@cf/google/gemma-4-26b-a4b-it');
    vi.stubEnv('GROQ_API_KEY', 'test');
    vi.stubEnv('CLOUDFLARE_AI_TOKEN', 'test');
    vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'test');
    const { routesNow } = await import('@/lib/ai/system-map/now');
    const steps = routesNow().find((one) => one.id === 'model-fails')!.steps;
    expect(steps.filter((step) => step.kind === 'model').map((step) => step.title)).toEqual(['gpt-oss 20B', 'Gemma 4']);
  });

  it("puts each company's own mark beside its name, once, and runs no model under the wrong one", async () => {
    const marks = () => [...document.querySelectorAll<HTMLElement>('[data-logo]')].map((box) => [box.parentElement!.parentElement!.textContent, box.querySelector('img')?.getAttribute('src')]);
    await part('models', 'gemma-4');
    expect(marks()).toEqual([['Cloudflare', '/landing/ai/cloudflare.png']]);
    expect(screen.getByRole('region', { name: 'Today' }).textContent).toContain('The 26B size, free and open, run by Cloudflare.');
    cleanup();
    await part('models', 'small-gemma');
    expect(marks()).toEqual([]);
    cleanup();
    vi.stubEnv('LYRA_FREE_POOL', 'groq:openai/gpt-oss-20b,cloudflare:@cf/google/gemma-4-26b-a4b-it');
    await route('model-fails');
    expect(marks()).toEqual([['Groq', '/landing/ai/groq.png'], ['Cloudflare', '/landing/ai/cloudflare.png']]);
    cleanup();
    await draw((await import('@/app/transparency/routes/page')).default());
    expect(marks()).toEqual([['Telegram', '/logos/telegram.svg']]);
  });

  it('is one tap from a part that is on it, or would change it', async () => {
    await part('reads', 'your-press');
    expect(screen.getByRole('link', { name: /Changes this route/ }).getAttribute('href')).toBe('/transparency/routes/press');
    cleanup();
    await part('speaks', 'telegram');
    expect(screen.getByRole('link', { name: /The route it takes/ }).getAttribute('href')).toBe('/transparency/routes/telegram');
  });
});

describe('the models, the tests and the limits', () => {
  it('lists every job a model does, once, with the count from the list of jobs', async () => {
    await draw((await import('@/app/transparency/models/page')).default());
    const all = Object.values((await import('@/lib/ai/ai-components.json')).default.components);
    expect(screen.getByRole('region', { name: 'Jobs on free, open models' }).textContent).toContain(`${all.filter((one) => one.mode === 'open').length} of ${all.length}`);
    const rows = (name: string) => within(screen.getByRole('region', { name })).getAllByRole('link').filter((link) => link.getAttribute('href')!.startsWith('/transparency/models/'));
    expect(rows('In the app')).toHaveLength(all.filter((one) => one.runs === 'app').length);
    expect(rows('On a schedule')).toHaveLength(all.filter((one) => one.runs !== 'app').length);
    expect(rows('On a schedule').map((link) => link.textContent)).toContain('100-chart read, built, switched off');
    for (const link of rows('Not built yet')) expect(link.textContent).toContain('not built yet');
  });

  it('says a second model checks the first, on the two jobs where one does, and never that it waits its turn', async () => {
    for (const id of ['filing-summaries', 'what-it-does']) {
      await draw(await (await import('@/app/transparency/models/[job]/page')).default({ params: Promise.resolve({ job: id }) }));
      const asked = within(screen.getByRole('region', { name: 'Who is asked' })).getAllByRole('link').map((link) => link.textContent);
      expect(asked).toEqual(['gpt-oss 120BAsked firstRun by Groq', 'Gemma 4Checks what the first one wroteRun by Cloudflare']);
      expect(screen.getByRole('region', { name: 'If either does not answer' })).toBeTruthy();
      cleanup();
    }
    await draw((await import('@/app/transparency/models/page')).default());
    expect(screen.getAllByText('Checks what the first one wrote')).toHaveLength(2);
  });

  it('opens a job to the models it asks, and what you get when none answers', async () => {
    const job = async (id: string) => draw(await (await import('@/app/transparency/models/[job]/page')).default({ params: Promise.resolve({ job: id }) }));
    await job('market-read');
    expect(within(screen.getByRole('region', { name: 'Who is asked' })).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/transparency/parts/models/gpt-oss-120b', '/transparency/parts/models/small-gemma']);
    expect(screen.getByRole('region', { name: 'If none answers' }).textContent).toContain('Figures only');
    cleanup();
    await job('why-this-idea');
    expect(screen.getByRole('region', { name: 'Today' }).textContent).toContain('Not built yet');
    expect(screen.queryByRole('region', { name: 'Who is asked' })).toBeNull();
  });

  it('opens every limit and every open question on its own page', async () => {
    const { LIMITS, MEASURES } = await import('@/lib/ai/system-map/limits');
    await draw((await import('@/app/transparency/limits/page')).default());
    const working = LIMITS.filter((one) => one.state === 'working').length;
    expect(within(screen.getByRole('region', { name: 'In place today' })).getAllByRole('link')).toHaveLength(working);
    const coming = within(screen.getByRole('region', { name: 'New powers need new limits' })).getAllByRole('link');
    expect(coming).toHaveLength(LIMITS.length - working);
    for (const link of coming) expect(link.textContent).toMatch(/Not built yet|Partly in place/);
    cleanup();
    await draw((await import('@/app/transparency/tests/page')).default());
    expect(screen.getByText('How Ask did in its last test')).toBeTruthy();
    for (const mark of askTest.models) expect(document.body.textContent).toContain(`${mark.passed} of ${mark.marked}`);
    expect(document.body.textContent).toContain(`${writtenDay(askTest.day)}: ${askTest.questions} made-up questions`);
    expect(document.body.textContent).toContain('This is not a ranking');
    // Only what Ask is given today: the questions that hand it a source it does not have are not counted.
    expect(askTest.questions).toBe(loadAskCases().filter((c) => contextOf(c) === 'today').length);
    const open = screen.getByRole('region', { name: 'What nobody can say yet' });
    expect(within(open).getAllByRole('link')).toHaveLength(MEASURES.length);
    expect(open.textContent).toContain('Not built yet: Thumbs under every answer');
    cleanup();
    await draw(await (await import('@/app/transparency/limits/[item]/page')).default({ params: Promise.resolve({ item: 'trade' }) }));
    expect(screen.getByRole('region', { name: 'Today' }).textContent).toContain('In place');
    cleanup();
    await draw(await (await import('@/app/transparency/tests/[item]/page')).default({ params: Promise.resolve({ item: 'ideas-pay' }) }));
    expect(screen.getByRole('region', { name: 'Today' }).textContent).toContain('Not built yet');
  });
});
