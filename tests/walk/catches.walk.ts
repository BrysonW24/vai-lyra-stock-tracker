import { expect, test } from '../e2e/support';
import { claim, stopWrites, walkPage, type Walk } from './walker';

/**
 * Proves, on every run, that the walk still catches each kind of fault. A made-up page holds one of each, beside a
 * sound one of the same sort, and the walk must name exactly the broken ones. Without this a walk that had stopped
 * seeing anything would be green every night.
 */
const HOME = '/walk-check';
const page = (body: string, script = '') => `<!doctype html><title>Made up</title><main>${body}</main><script>${script}</script>`;
const back = `<a href="${HOME}">Back to the start</a>`;

const PAGES: Record<string, string> = {
  [HOME]: page(
    `<h1>Start</h1>
     <button onclick="document.querySelector('#out').textContent='Pressed'">Works</button><p id="out"></p>
     <button>Dead button</button>
     <button onclick="throw new Error('made-up fault')">Breaks</button>
     <button onclick="fetch('/api/walk-check', { method: 'POST' })">Keeps it</button>
     <button onclick="document.title='gone'">Delete everything</button>
     <button onclick="document.querySelector('#good').hidden=false">Open a good sheet</button>
     <button onclick="document.querySelector('#bad').hidden=false">Open a stuck sheet</button>
     <a href="${HOME}/sound">A sound page</a>
     <a href="${HOME}/missing">A page that is not there</a>
     <a href="${HOME}/alone">A page with no way on</a>
     <a href="${HOME}/reads?name=NVDA">A value that is used</a>
     <a href="${HOME}/deaf?name=NVDA">A value that is ignored</a>
     <a href="${HOME}/sound#nowhere">A place that is not on the page</a>
     <a href="https://example.com/">Somewhere else</a>
     <div role="dialog" aria-label="Good sheet" id="good" hidden><p>Hello</p><button onclick="this.parentElement.hidden=true">Close</button></div>
     <div role="dialog" aria-label="Stuck sheet" id="bad" hidden><p>Hello</p><button>Close</button></div>`,
  ),
  [`${HOME}/sound`]: page(`<h1>Sound</h1>${back}`),
  [`${HOME}/alone`]: page('<h1>Alone</h1>'),
  [`${HOME}/reads`]: page(`<h1>Reads</h1><p id="who"></p>${back}`, `document.querySelector('#who').textContent = new URLSearchParams(location.search).get('name') ?? 'Everyone'`),
  [`${HOME}/deaf`]: page(`<h1>Deaf</h1>${back}`),
};

test('the walk names every kind of fault on a made-up page, and nothing that is sound', async ({ page: tab, problems, browser, baseURL }, info) => {
  const serve = (target: typeof tab) =>
    target.context().route(`**${HOME}**`, (route) => {
      const body = PAGES[new URL(route.request().url()).pathname];
      return route.fulfill({ status: body ? 200 : 404, contentType: 'text/html', body: body ?? page('<h1>That page does not exist</h1>') });
    });
  await serve(tab);
  const writes: string[] = [];
  await stopWrites(tab, writes);
  const walk: Walk = {
    as: 'made up', width: info.project.name, origin: baseURL!, routes: [], problems, writes, browser,
    freshPage: async () => {
      const context = await browser.newContext({ baseURL });
      const fresh = await context.newPage();
      fresh.on('close', () => void context.close());
      await serve(fresh);
      return fresh;
    },
    // The made-up pages live in the browser, so the server cannot be asked for them.
    ask: async (url) => (PAGES[url.pathname] ? null : 'is not found'),
  };
  const report = await walkPage(tab, HOME, walk);
  const found = report.faults.map((one) => `${one.what}: ${one.path.slice(1).join(' > ')}`).sort();
  expect(found).toEqual([
    'does nothing: Dead button',
    'error: Breaks',
    'no way back: A page with no way on',
    'no way out: Open a stuck sheet',
    'not found: A page that is not there',
    'value ignored: A place that is not on the page',
    'value ignored: A value that is ignored',
  ].sort());
  expect(writes).toEqual(['POST /api/walk-check']);
  expect(report.skipped).toEqual(expect.arrayContaining([
    { control: 'button "Delete everything"', why: 'deletes or removes' },
    { control: 'link "Somewhere else" (https://example.com/)', why: 'leaves Lyra' },
  ]));
  expect(claim('made up', info.project.name, 'link', `${HOME}/sound`), 'a link is followed once in a run').toBe(false);
});
