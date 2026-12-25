import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '../e2e/support';
import { claim, stopWrites, walkPage, wrongWithAddress, type Walk } from './walker';

/**
 * Proves, on every run, that the walk still catches each kind of fault. A made-up page holds one of each, beside a
 * sound one of the same sort, and the walk must name exactly the broken ones. Without this a walk that had stopped
 * seeing anything would be green every night.
 */
const HOME = '/walk-check';
const page = (body: string, script = '') => `<!doctype html><title>Made up</title><main>${body}</main><script>${script}</script>`;
const back = `<a href="${HOME}">Back to the start</a>`;

// As the app draws its own "Skip to content": clipped away until it has the keyboard. The padding matters. It gives the link
// a box and no room for its words, and then Safari's innerText says it has none.
const skips = `<style>.skip{box-sizing:border-box;position:absolute;width:1px;height:1px;padding:12px 16px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
  .skip.shows:focus{position:fixed;left:12px;top:12px;width:auto;height:auto;overflow:visible;clip:auto;background:#fff}</style>
  <a class="skip shows" href="#content">Skip to the content</a>
  <a class="skip" href="#unseen">Skip to it with a link that never shows</a>
  <a class="skip shows" href="#still">Skip to where the keyboard cannot go</a>
  <p id="content" tabindex="-1">Content</p><p id="unseen" tabindex="-1">Unseen</p><p id="still">Still</p>`;

const PAGES: Record<string, string> = {
  [HOME]: page(
    `${skips}<h1>Start</h1>
     <button onclick="document.querySelector('#out').textContent='Pressed'">Works</button><p id="out"></p>
     <button>Dead button</button>
     <button>Sample button</button>
     <a href="/visual-library">The sample parts</a>
     <div style="position:relative;width:200px;height:40px"><button>Covered button</button><div style="position:absolute;inset:0"></div></div>
     <button onclick="fetch('/api/walk-down').then(() => { document.querySelector('#out').textContent='Read' })">Reads from what is down</button>
     <select aria-label="Dead list"><option>One</option><option>Two</option></select>
     <select aria-label="Working list" onchange="window.chosen=this.value"><option>One</option><option>Two</option></select>
     <input type="checkbox" aria-label="Dead tick"><input type="checkbox" aria-label="Working tick" onchange="window.ticked=this.checked">
     <a href="${HOME}/app" onclick="event.preventDefault(); history.pushState(null, '', this.href); document.title='App'; document.querySelector('h1').textContent='App'">A page that forgets the way back</a>
     <button onclick="throw new Error('made-up fault')">Breaks</button>
     <button onclick="fetch('/api/walk-check', { method: 'POST' })">Keeps it</button>
     <button onclick="document.title='gone'">Delete everything</button>
     <button onclick="document.querySelector('#good').hidden=false">Open a good sheet</button>
     <button onclick="document.querySelector('#bad').hidden=false">Open a stuck sheet</button>
     <button onclick="document.querySelector('#full').hidden=false">Open a sheet over the whole screen</button>
     <button onclick="fetch('${HOME}/slow', { headers: { RSC: '1' } }).then(() => { document.querySelector('#out').textContent='Arrived' })">Waits for its page</button>
     <a href="${HOME}/sound">A sound page</a>
     <a href="${HOME}/missing">A page that is not there</a>
     <a href="${HOME}/alone">A page with no way on</a>
     <a href="${HOME}/reads?name=NVDA">A value that is used</a>
     <a href="${HOME}/deaf?name=NVDA">A value that is ignored</a>
     <a href="${HOME}/sound#nowhere">A place that is not on the page</a>
     <a href="https://example.com/">Somewhere else</a>
     <div role="dialog" aria-label="Good sheet" id="good" hidden><p>Hello</p><button onclick="this.parentElement.hidden=true">Close</button><button>Done</button></div>
     <div role="dialog" aria-label="Stuck sheet" id="bad" hidden><p>Hello</p><button>Close</button></div>
     <div role="dialog" aria-label="Whole screen" id="full" hidden style="position:fixed;inset:0">
       <button aria-label="Close from outside" style="position:absolute;inset:0;width:100%;height:100%" onclick="this.parentElement.hidden=true"></button>
       <div style="position:absolute;inset:0;background:#fff"><p>Hello</p><button onclick="document.querySelector('#full').hidden=true">Close</button>
         <div style="position:relative;width:200px;height:40px"><button>Dismiss</button><div style="position:absolute;inset:0"></div></div></div></div>`,
  ),
  '/visual-library': page(`<h1>Sample parts</h1>${back}`),
  [`${HOME}/app`]: page(`<h1>App</h1>${back}`),
  [`${HOME}/sound`]: page(`<h1>Sound</h1>${back}`),
  [`${HOME}/alone`]: page('<h1>Alone</h1>'),
  [`${HOME}/reads`]: page(`<h1>Reads</h1><p id="who"></p>${back}`, `document.querySelector('#who').textContent = new URLSearchParams(location.search).get('name') ?? 'Everyone'`),
  [`${HOME}/deaf`]: page(`<h1>Deaf</h1>${back}`),
};

test('the walk names every kind of fault on a made-up page, and nothing that is sound', async ({ page: tab, problems, browser, baseURL }, info) => {
  const serve = (target: typeof tab) =>
    target.context().route((url) => url.pathname.startsWith(HOME) || ['/visual-library', '/api/walk-down'].includes(url.pathname), async (route) => {
      if (route.request().url().endsWith('/slow')) {
        await new Promise((later) => setTimeout(later, 3_000)); // Longer than a press is watched for.
        return route.fulfill({ contentType: 'text/html', body: page('<h1>Arrived</h1>') });
      }
      if (route.request().url().endsWith('/api/walk-down')) return route.fulfill({ status: 503, json: {} });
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
    sample: (_page, control) => control.name === 'Sample button',
    // The made-up pages live in the browser, so the server cannot be asked for them.
    ask: async (url) => (PAGES[url.pathname] ? null : 'is not found'),
  };
  const report = await walkPage(tab, HOME, walk);
  const found = report.faults.map((one) => `${one.what}: ${one.path.slice(1).join(' > ')}`).sort();
  expect(found).toEqual([
    'cannot be pressed: Covered button',
    'cannot be pressed: Skip to it with a link that never shows',
    'does nothing: Skip to where the keyboard cannot go',
    'does nothing: Dead button',
    'does nothing: Dead list',
    'does nothing: Dead tick',
    'does nothing: Open a good sheet > Done',
    'cannot be pressed: Open a sheet over the whole screen > Dismiss',
    'error: Reads from what is down',
    'no way back: A page that forgets the way back',
    'error: Breaks',
    'leads to sample parts: The sample parts',
    'no way back: A page with no way on',
    'no way out: Open a stuck sheet',
    'not found: A page that is not there',
    'value ignored: A place that is not on the page',
    'value ignored: A value that is ignored',
  ].sort());
  // It says what was in the way, so a red can be placed without running the walk again.
  expect(report.faults.find((one) => one.path.at(-1) === 'Covered button')?.waiting).toContain('intercepts pointer events');
  expect(report.followed).toContain(`${HOME}#content`);
  expect(report.samples).toEqual(['Sample button']);
  expect(writes).toEqual(['POST /api/walk-check']);
  expect(report.skipped).toEqual(expect.arrayContaining([
    { control: 'button "Delete everything"', why: 'deletes or removes' },
    { control: 'link "Somewhere else" (https://example.com/)', why: 'leaves Lyra' },
  ]));
  expect(claim('made up', info.project.name, 'link', `${HOME}/sound`), 'a link is followed once in a run').toBe(false);
});

test('a made-up page the walk has no time for is a fault, not a page with nothing wrong', async ({ page: tab, problems, browser, baseURL }, info) => {
  await tab.context().route((url) => url.pathname.startsWith(HOME), (route) => route.fulfill({ contentType: 'text/html', body: PAGES[`${HOME}/sound`] }));
  const walk: Walk = { as: 'made up', width: info.project.name, origin: baseURL!, routes: [], problems, writes: [], browser, freshPage: async () => tab, minutes: 0 };
  expect((await walkPage(tab, `${HOME}/sound`, walk)).faults).toEqual([{ what: 'not finished', path: [`${HOME}/sound`], detail: `nothing on ${HOME}/sound was reached in 0 minutes` }]);
});

test('a made-up page that sends the reader to the front door is a fault, not a page with nothing on it', async ({ page: tab, problems, browser, baseURL }, info) => {
  await tab.context().route((url) => url.pathname.startsWith(HOME) || url.pathname === '/welcome', (route) =>
    route.fulfill({ contentType: 'text/html', body: page(`<h1>Welcome</h1>${back}`, `if (location.pathname !== '/welcome') location.replace('/welcome')`) }));
  const walk: Walk = { as: 'signed in', width: info.project.name, origin: baseURL!, routes: [], problems, writes: [], browser, freshPage: async () => tab };
  const report = await walkPage(tab, HOME, walk);
  expect(report.faults).toEqual([{ what: 'sent away', path: [HOME], detail: `${HOME} sends the signed in reader to /welcome` }]);
});

test('a made-up server closing a quiet connection is not a fault, and a page that drops its reader is', async ({ page: tab }) => {
  // Resets /asked on a connection that has already carried a request, as a server does when it closes a quiet one just as
  // the next request arrives. Resets /drops every time.
  const used = new WeakSet<object>();
  const server = createServer((request, answer) => {
    const again = used.has(request.socket);
    used.add(request.socket);
    if (request.url === '/drops' || (request.url === '/asked' && again)) return void request.socket.resetAndDestroy();
    answer.setHeader('content-type', 'text/html');
    answer.end(page('<h1>Here</h1>'));
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  try {
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    // Shows the made-up server resets as said. Without this the two passes below could mean nothing.
    await tab.request.get(`${origin}/first`);
    await expect(tab.request.get(`${origin}/asked`)).rejects.toThrow('ECONNRESET');

    await stopWrites(tab, []);
    await tab.goto(`${origin}/`);
    // A page fetched ahead of time goes through the walk as well, and must leave no connection behind it.
    expect(await tab.evaluate(() => fetch('/ahead', { headers: { 'next-router-prefetch': '1' } }).then((answer) => answer.status))).toBe(200);
    expect(await wrongWithAddress(tab, new URL(`${origin}/asked`))).toBeNull();
    expect(await wrongWithAddress(tab, new URL(`${origin}/asked`))).toBeNull();
    expect(await wrongWithAddress(tab, new URL(`${origin}/drops`))).toContain('ECONNRESET');
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
