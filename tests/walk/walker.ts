import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, Page, Request } from '@playwright/test';
import { pageAsRead, readControls, startWatching, whatHappened, type Reading, type Seen } from './in-page';
import { ANOTHER_VALUE, isSampleButton, isSamplePage, kindOfLink, maySendOn, valueWasUsed, whyNotFollowed, whyNotPressed } from './rules';

export type Fault = {
  what: string;
  path: string[];
  detail: string;
  /** What the page was waiting for, or what stopped the press. Kept apart, because it differs between runs and the fault does not. */
  waiting?: string;
};
export type PageReport = {
  as: string;
  width: string;
  page: string;
  /** Where the page sent the reader, when it is not a page of its own. */
  sentTo?: string;
  pressed: string[];
  followed: string[];
  /** Links of a kind already followed several times: the server was asked for each, and had to answer with a page. */
  asked: string[];
  /** Pressed or followed from another page in the same run (the menus, a link met twice). */
  elsewhere: number;
  /** Further rows of a list whose first rows were pressed. */
  alike: Record<string, number>;
  skipped: { control: string; why: string }[];
  /** Buttons that do nothing on the page of sample parts, each named in rules.ts. */
  samples: string[];
  /** Writes the page asked for when something was pressed. Each was stopped before it left the browser. */
  stopped: string[];
  faults: Fault[];
  seconds: number;
};

export type Walk = {
  as: string;
  width: string;
  origin: string;
  routes: readonly string[];
  /** Uncaught errors and console errors of the page, filled as they happen. */
  problems: string[];
  /** Writes the page asked for. Each was stopped in the browser (stopWrites). */
  writes: string[];
  browser: Browser;
  /** Makes a page of the same reader with nothing remembered, for reading an address on its own. */
  freshPage: () => Promise<Page>;
  minutes?: number;
  /** Which buttons are samples. Only the walk's own check gives another answer. */
  sample?: typeof isSampleButton;
  /** Asks for an address on its own. Only the walk's own check (catches.walk.ts) gives another way. */
  ask?: (url: URL) => Promise<string | null>;
};

/** Of each kind, how many are pressed or followed in full. */
const ROWS_PRESSED = 2;
const LINKS_FOLLOWED = 3;
const CLAIMS = join(process.cwd(), 'walk-report', 'claims');

/** True for the first caller in the whole run, across every worker. Making a folder is one step, so two cannot both win. */
export function claim(...key: string[]): boolean {
  mkdirSync(CLAIMS, { recursive: true });
  try {
    mkdirSync(join(CLAIMS, Buffer.from(key.join('|')).toString('base64url').slice(0, 220)));
    return true;
  } catch {
    return false;
  }
}

/** Requests that only count what was pressed. A button that does this and nothing else does nothing for the reader. */
const COUNTING = /\/api\/(interaction|notifications\/engaged)\b|\/_vercel\//;

/** A page the app fetches before anybody asks for it, because a link to it is on screen. */
const aheadOfTime = (request: Request) => Boolean(request.headers()['next-router-prefetch']);

/**
 * Sent with everything the walk asks the server for itself, so each request has a connection of its own. Playwright keeps
 * connections open to use again, and the server closes one that has been quiet for five seconds. A request sent just then
 * is reset before the server reads it, and on the night of 26 Dec 2026 the walk blamed /portfolio for that. Every request
 * must carry it: one that does not leaves a connection behind for the next. On a connection of its own a reset is the
 * server's, so it is a fault, and nothing is asked twice.
 */
const ON_ITS_OWN = { connection: 'close' };

/** Stops every write the page asks for, so nothing is ever sent, saved or deleted whatever is pressed. */
export async function stopWrites(page: Page, writes: string[]): Promise<void> {
  await page.context().route('**/*', async (route) => {
    const request = route.request();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
      if (!aheadOfTime(request)) return route.fallback();
      // The app never reads the answer it gets ahead of time for a page that is not there, so the browser keeps that
      // connection. Six such links and nothing loads any more: one broken link would stop the walk that is there to find it.
      // When the walk's own asking fails, the browser asks for itself. An abort here was printed by the app as an error of
      // the page, and the walk then blamed the page for it.
      return route.fetch({ maxRetries: 2, headers: { ...request.headers(), ...ON_ITS_OWN } }).then((response) => route.fulfill({ response })).catch(() => route.fallback().catch(() => undefined));
    }
    const { pathname } = new URL(request.url());
    if (!COUNTING.test(pathname)) writes.push(`${request.method()} ${pathname}`);
    return route.fulfill({ status: 503, json: { error: 'Stopped by the walk: it never writes.' } });
  });
}

type Known = { control: Seen; steps: string[]; state: 'todo' | 'done'; tries: number };

const label = (control: Seen) => `${control.role} "${control.name}"${control.href ? ` (${control.href})` : ''}`;
const read = (page: Page) => page.evaluate(readControls);

/** The page's requests to Lyra that have no answer yet, with when each was asked. */
const waitingOn = new WeakMap<Page, Map<Request, number>>();

type Ask = { url: string; at: number; answered?: number; over?: number; failed?: boolean };
/** Every page the app asked for because something was pressed, oldest first. */
const pagesAsked = new WeakMap<Page, Ask[]>();
const asksForAPage = (request: Request) => !aheadOfTime(request) && (request.isNavigationRequest() || request.headers()['rsc'] === '1');
function requestsOf(page: Page): Map<Request, number> {
  const known = waitingOn.get(page);
  if (known) return known;
  const waiting = new Map<Request, number>();
  waitingOn.set(page, waiting);
  const asks: Ask[] = [];
  const askOf = new Map<Request, Ask>();
  pagesAsked.set(page, asks);
  page.on('request', (request) => {
    if (aheadOfTime(request) || !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(request.url())) return;
    waiting.set(request, Date.now());
    if (!asksForAPage(request)) return;
    const ask: Ask = { url: request.url(), at: Date.now() };
    asks.push(ask);
    askOf.set(request, ask);
  });
  page.on('response', (answer) => { const ask = askOf.get(answer.request()); if (ask) ask.answered = Date.now(); });
  const over = (failed: boolean) => (request: Request) => {
    waiting.delete(request);
    const ask = askOf.get(request);
    if (ask) Object.assign(ask, { over: Date.now(), failed });
  };
  page.on('requestfinished', over(false)).on('requestfailed', over(true));
  return waiting;
}

/** Why a press has not opened its page: whether the page was asked for, and how far the answer got. Said beside the fault. */
async function heldUp(page: Page, since: number, url: URL): Promise<string> {
  const now = Date.now();
  const after = (at: number, from: number) => `${((at - from) / 1000).toFixed(1)} s`;
  const ask = (pagesAsked.get(page) ?? []).filter((one) => one.at >= since).at(-1);
  const others = [...requestsOf(page)].filter(([request]) => request.url() !== ask?.url).map(([request, at]) => `${new URL(request.url()).pathname} (${after(now, at)})`);
  const said = !ask ? 'the browser never asked for the page'
    : ask.failed ? `asked for, and failed after ${after(ask.over!, ask.at)}`
    : ask.over ? `asked for, and all of it was there after ${after(ask.over, ask.at)}`
    : ask.answered ? `asked for, and the answer began after ${after(ask.answered, ask.at)} and has not ended after ${after(now, ask.at)}`
    : `asked for, and no answer after ${after(now, ask.at)}`;
  const asked = Date.now();
  const again = await page.request.get(url.href.split('#')[0], { timeout: 30_000, headers: ON_ITS_OWN }).then(() => `the same address on its own took ${after(Date.now(), asked)}`, () => 'the same address on its own did not answer');
  return `${said}; ${again}${others.length ? `; also waiting for ${others.slice(0, 4).join(', ')}` : ''}`;
}

/**
 * Waits until the page has what it asked for. The address is not enough: on Back the app changes the address at once and
 * the page a moment later, and a walk that read it in between would be judging the page it had just left. One slow
 * request is not waited for past ten seconds.
 */
export async function settle(page: Page): Promise<void> {
  const waiting = requestsOf(page);
  await page.waitForLoadState('load', { timeout: 15_000 }).catch(() => undefined);
  const until = Date.now() + 15_000;
  for (let quiet = 0; quiet < 4 && Date.now() < until; ) {
    await page.waitForTimeout(125);
    quiet = [...waiting.values()].some((asked) => Date.now() - asked < 10_000) ? 0 : quiet + 1;
  }
}

/**
 * What stopped a press, in the browser's words: what was over the control, or that it was moving, hidden or off the screen.
 * When it gave no such reason, the last line it wrote says how far the press got. The first says only that time ran out.
 */
export function stoppedBy(error: unknown): string {
  const lines = String(error).replace(/\u001b\[[0-9;]*m/g, '').split('\n').map((line) => line.replace(/^[\s-]+/, '').trim()).filter(Boolean);
  const said = lines.filter((line) => /intercepts pointer events|is not (stable|visible|enabled)|outside of the viewport|was detached/.test(line));
  return (said.at(-1) ?? lines.at(-1) ?? '').slice(0, 240);
}

// THROWAWAY, never merged: what is printed about every press, for one run of /visual-library in Safari's engine.
export const pressTimes = new Map<string, { name: string; hover: number; press: number }[]>();
const within = <T>(work: Promise<T>, ms: number): Promise<T | string> => Promise.race([work.catch((error) => `failed: ${String(error).split('\n')[0].slice(0, 120)}`), new Promise<string>((done) => setTimeout(() => done(`no answer in ${ms} ms`), ms))]);
const lastLines = (error: unknown) => String(error).replace(/\u001b\[[0-9;]*m/g, '').split('\n').map((line) => line.trim()).filter(Boolean).slice(-6);
/** How the page is just after a failed press: whether it answers, draws, moves, and what lies where the button is. */
const pageNow = (page: Page, id: number) => within(page.evaluate(async (wanted) => {
  const target = document.querySelector(`[data-walk="${wanted}"]`);
  const top = () => (target ? Math.round(target.getBoundingClientRect().top) : null);
  const before = { scroll: Math.round(window.scrollY), top: top() };
  let frames = 0;
  const from = performance.now();
  await new Promise<void>((done) => { const tick = () => { frames += 1; if (performance.now() - from > 500) done(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const box = target?.getBoundingClientRect();
  const hit = box ? document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) : null;
  return {
    stillMarked: Boolean(target), marks: document.querySelectorAll('[data-walk]').length, before, after: { scroll: Math.round(window.scrollY), top: top() }, frames,
    height: document.documentElement.scrollHeight, screen: window.innerHeight, sideways: Math.round(window.scrollX),
    running: document.getAnimations().filter((one) => one.playState === 'running').length,
    under: hit ? (target!.contains(hit) ? 'itself' : hit.outerHTML.slice(0, 120)) : 'nothing',
  };
}, id), 5_000);

/** Whether the place a skip link names has the keyboard. A place that is not on the page is named as that fault instead. */
const hasTheKeyboard = (page: Page, id: string) =>
  page.waitForFunction((wanted) => {
    const place = document.getElementById(wanted);
    return !place || place.contains(document.activeElement);
  }, id, { timeout: 2_000 }).then(() => true, () => false);

const SKIPS = /^skip to\b/i;

/** Which page is on screen, by what it shows. The address can change before the page does. */
const shown = (page: Page) =>
  page.evaluate(() => [document.title, ...[...document.querySelectorAll('h1')].map((heading) => heading.textContent?.trim() ?? '')].join(' | ')).catch(() => '');

/** What is wrong with the page now on screen, as a reader would meet it, or null. */
async function wrongWith(page: Page): Promise<string | null> {
  if (await page.getByText(/This page hit a problem|Lyra could not start/).count()) return 'shows the crash page';
  if (await page.getByText('That page does not exist').count()) return 'is not found';
  return null;
}

/** What is wrong with an address asked for on its own, or null. */
export async function wrongWithAddress(page: Page, url: URL): Promise<string | null> {
  try {
    const answer = await page.request.get(url.href.split('#')[0], { timeout: 30_000, headers: ON_ITS_OWN });
    if (answer.status() >= 400) return `answers ${answer.status()}`;
    if ((await answer.text()).includes('NEXT_HTTP_ERROR_FALLBACK;404')) return 'is not found';
    const landed = new URL(answer.url()).pathname;
    if (/^\/(welcome|auth\/login)$/.test(landed) && landed !== url.pathname) return `sends the reader away to ${landed}`;
    return null;
  } catch (error) {
    return `does not answer (${String(error).split('\n')[0].slice(0, 80)})`;
  }
}

/** Reads an address with the value it carries and, twice, without it. Null when the page used the value. */
export async function ignoredValue(walk: Walk, url: URL): Promise<string | null> {
  const page = await walk.freshPage();
  requestsOf(page);
  try {
    const bare = `${url.origin}${url.pathname}`;
    const readings: string[][] = [];
    for (const address of [bare, bare, url.href]) {
      // Between two addresses that differ only after the #, a browser does not load the page again.
      await page.goto('about:blank');
      await page.goto(address);
      await settle(page);
      await page.waitForTimeout(500);
      readings.push(await page.evaluate(pageAsRead));
    }
    if (new URL(page.url()).pathname !== url.pathname) return null; // It chose where to send the reader.
    const id = decodeURIComponent(url.hash.slice(1));
    if (id && !url.search && (await page.evaluate((wanted) => Boolean(document.getElementById(wanted)), id))) return null;
    if (valueWasUsed(readings[2], readings[0], readings[1])) return null;
    // The link may name what the page opens on anyway. Then another value has to make the difference.
    for (const [key, value] of url.searchParams) {
      if (!ANOTHER_VALUE[key] || ANOTHER_VALUE[key] === value) continue;
      const other = new URL(url.href);
      other.searchParams.set(key, ANOTHER_VALUE[key]);
      await page.goto('about:blank');
      await page.goto(other.href);
      await settle(page);
      if (valueWasUsed(await page.evaluate(pageAsRead), readings[0], readings[1])) return null;
    }
    return `${url.pathname} is the same page with and without ${url.search}${url.hash}`;
  } finally {
    await page.close();
  }
}

/** Opens one page, presses everything on it and in whatever that opens, and follows every link once. */
export async function walkPage(page: Page, start: string, walk: Walk): Promise<PageReport> {
  const began = Date.now();
  const minutes = walk.minutes ?? 9;
  const report: PageReport = { as: walk.as, width: walk.width, page: start, pressed: [], followed: [], asked: [], elsewhere: 0, alike: {}, skipped: [], samples: [], stopped: [], faults: [], seconds: 0 };
  const now = { path: [start] };
  // A page that has frozen answers nothing, not even a question about itself. It is a fault with a path like any other.
  let bell: NodeJS.Timeout | undefined;
  const stuck = new Promise<'stuck'>((ring) => { bell = setTimeout(() => ring('stuck'), (minutes + 1) * 60_000); });
  const walked = walkInto(report, page, start, walk, began + minutes * 60_000, now);
  if ((await Promise.race([walked, stuck])) === 'stuck') {
    walked.catch(() => undefined); // It ends when the page is closed.
    report.faults.push({ what: 'not finished', path: [...now.path], detail: `${start} stopped answering` });
  }
  clearTimeout(bell);
  report.stopped = [...new Set(walk.writes)];
  report.seconds = Math.round((Date.now() - began) / 1000);
  return report;
}

async function walkInto(report: PageReport, page: Page, start: string, walk: Walk, deadline: number, doing: { path: string[] }): Promise<void> {
  const known = new Map<string, Known>();
  const perKind = new Map<string, number>();
  const checkedDialogs = new Set<string>();
  let opened: string | null = null; // the key of the press that led to what is on screen now

  const nameOf = (key: string) => known.get(key)?.control.name ?? key;
  const pathTo = (key: string | null) => (key ? [start, ...known.get(key)!.steps.map(nameOf), nameOf(key)] : [start]);
  const fault = (what: string, path: string[], detail: string, waiting?: string) => {
    if (!report.faults.some((seen) => seen.what === what && seen.detail === detail)) report.faults.push({ what, path, detail, ...(waiting ? { waiting } : {}) });
  };
  const errorsSince = (from: number, path: string[]) => {
    // A write the walk stopped is reported by the browser as a failed request (503). That is the walk's doing, not the
    // page's. A read that answers 503 is the page's own, and is added to the problems by its own words below.
    // A 401 is the server telling a visitor that a thing needs an account, which is an answer and not a fault.
    const real = walk.problems.slice(from).filter((problem) => !/status of (503|401)/.test(problem));
    for (const problem of real) fault('error', path, problem.replace(/([?&])_rsc=[\w-]+/g, '$1_rsc').slice(0, 220)); // Its value differs each time; the fault does not.
    return real.length > 0;
  };

  const keyed = (reading: Reading) => {
    const count = new Map<string, number>();
    return reading.controls.map((control) => {
      const base = [control.role, control.name, control.href ?? '', reading.dialog ?? ''].join('|');
      const nth = count.get(base) ?? 0;
      count.set(base, nth + 1);
      return { key: `${base}|${nth}`, control };
    });
  };
  const leadsToSamples = (href: string) => {
    const url = URL.canParse(href, page.url()) ? new URL(href, page.url()) : null;
    return url !== null && url.origin === walk.origin && isSamplePage(url.pathname);
  };
  const look = async () => {
    const reading = await read(page);
    const now = keyed(reading);
    for (const { key, control } of now) {
      const before = known.get(key);
      if (before) before.control = { ...control, name: before.control.name };
      else if (control.href !== undefined && !isSamplePage(here.pathname) && leadsToSamples(control.href)) {
        // Judged here, where every link of every page is met, and not where a link is followed once in a run.
        fault('leads to sample parts', [...pathTo(opened), control.name], `${label(control)} on ${here.pathname}: readers reach the page of sample parts, so its exception in rules.ts ends`);
      }
      if (!before) known.set(key, { control, steps: opened ? [...known.get(opened)!.steps, opened] : [], state: 'todo', tries: 0 });
    }
    return { reading, now };
  };
  const open = async (steps: string[]) => {
    await page.goto(start);
    await settle(page);
    opened = null;
    for (const step of steps) {
      const found = keyed(await read(page)).find(({ key }) => key === step);
      if (!found) return false;
      await page.locator(`[data-walk="${found.control.id}"]`).click({ timeout: 3_000 }).catch(() => undefined);
      await settle(page);
      opened = step;
    }
    return true;
  };

  let stopped = ''; // Why the last press could not be made.
  /** Presses one control, already read as `id`. Returns what it did; empty is nothing; null is that it could not be pressed. */
  const press = async (control: Seen): Promise<string[] | null> => {
    const target = page.locator(`[data-walk="${control.id}"]`);
    const did: string[] = [];
    const from = page.url();
    const wrote = walk.writes.length;
    let pressedAt = Date.now();
    let hoverTook = 0;
    let hoverSaid: string[] = [];
    const timed = () => { const all = pressTimes.get(walk.width) ?? []; all.push({ name: label(control), hover: hoverTook, press: Date.now() - pressedAt }); pressTimes.set(walk.width, all); };
    const popup = () => did.push('opened a new tab');
    const native = (box: { dismiss: () => Promise<void> }) => { did.push('asked first'); void box.dismiss().catch(() => undefined); };
    const file = () => did.push('gave a file');
    page.on('popup', popup).on('dialog', native).on('download', file).on('filechooser', file);
    try {
      const hoverFrom = Date.now();
      await target.hover({ timeout: 3_000 }).catch((error) => { hoverSaid = lastLines(error); });
      hoverTook = Date.now() - hoverFrom;
      await page.evaluate(startWatching, 250);
      pressedAt = Date.now();
      if (control.role === 'combobox') {
        const other = await target.evaluate((select) => [...(select as HTMLSelectElement).options].find((option) => !option.selected && !option.disabled)?.value).catch(() => undefined);
        if (other !== undefined) await target.selectOption(other, { timeout: 3_000 });
        else await target.click({ timeout: 3_000 });
      } else if (SKIPS.test(control.name)) {
        // Shown only when the keyboard reaches it. So, as a person does: reach it, see it with nothing over it, press Enter.
        await target.focus();
        await target.click({ trial: true, timeout: 3_000 }); // Only looks: a trial presses nothing.
        await page.keyboard.press('Enter');
      } else if (/^(checkbox|radio)$/.test(control.role) && (await target.evaluate((box) => Boolean(box.closest('label'))))) {
        // The box itself is often drawn by its label, which is what a finger lands on.
        await target.locator('xpath=ancestor::label[1]').click({ timeout: 3_000 });
      } else await target.click({ timeout: 3_000 });
      timed();
    } catch (error) {
      stopped = stoppedBy(error);
      timed();
      const pressTook = Date.now() - pressedAt;
      console.log(`PRESS ${JSON.stringify({ walk: `${walk.as}, ${walk.width}`, button: label(control), said: stopped, hoverTook, hoverSaid, pressTook, log: lastLines(error), page: await pageNow(page, control.id) })}`);
      return null;
    } finally {
      let until = Date.now() + 2_000;
      while (did.length === 0 && Date.now() < until) {
        // A button that has asked for a page (Back on a figure) has done something. It gets the fifteen seconds a link gets.
        const asking = control.href === undefined && (pagesAsked.get(page) ?? []).some((ask) => ask.at >= pressedAt && !ask.over);
        if (asking && Date.now() < pressedAt + 15_000) until = Date.now() + 1_000;
        if (page.url() !== from) did.push('moved');
        else if (walk.writes.length > wrote) did.push(`asked to save (stopped: ${walk.writes.at(-1)})`);
        else did.push(...(await page.evaluate(whatHappened, control.id).catch(() => ['a new page'])));
        if (did.length === 0) await page.waitForTimeout(100);
      }
      page.off('popup', popup).off('dialog', native).off('download', file).off('filechooser', file);
      for (const other of page.context().pages()) if (other !== page && (await other.opener()) === page) await other.close();
    }
    return did;
  };

  /** A page just arrived at must be sound and must offer a way on or back. */
  const arrived = async (path: string[], wanted?: URL) => {
    await settle(page);
    const now = new URL(page.url());
    const wrong = await wrongWith(page);
    if (wrong) return fault(wrong === 'is not found' ? 'not found' : 'error', path, `${now.pathname}${now.search} ${wrong}`);
    // A link that leads there has been named already, in look(). This is a button that does.
    if (!wanted && isSamplePage(now.pathname) && !isSamplePage(new URL(start, walk.origin).pathname)) fault('leads to sample parts', path, `${start} leads readers to ${now.pathname}, so its exception in rules.ts ends`);
    if (wanted && /^\/(welcome|auth\/login)$/.test(now.pathname) && now.pathname !== wanted.pathname) return fault('sent away', path, `${wanted.pathname} sends the reader to ${now.pathname}`);
    const wayOut = ({ controls }: Reading) => controls.some((control) =>
      control.href !== undefined ? whyNotFollowed(control.href, walk.origin) === null && new URL(control.href, now.href).pathname !== now.pathname : control.closes || /\b(back|home|close|skip|not now|done)\b/i.test(control.name));
    let reading = await read(page);
    // The frame of a page can come after its address does.
    for (let tries = 0; tries < 20 && !wayOut(reading); tries += 1) {
      await page.waitForTimeout(1_000);
      reading = await read(page);
    }
    if (!wayOut(reading)) fault('no way back', path, `${now.pathname}${reading.dialog ? `, with "${reading.dialog}" open,` : ''} shows no link to another page and no way back`);
  };

  /** On from a place jumped to, and Back: it must be the page again, not only its address. */
  const backToAJump = async (path: string[], source: string) => {
    const on = (await read(page)).controls.find((control) => {
      if (control.href === undefined || control.newTab || whyNotFollowed(control.href, walk.origin)) return false;
      const url = new URL(control.href, page.url());
      return url.pathname !== here.pathname && !url.hash && !url.pathname.startsWith('/api/');
    });
    if (!on || (await press(on)) === null) return;
    await page.waitForURL((now) => now.pathname !== here.pathname, { timeout: 15_000 }).catch(() => undefined);
    await settle(page);
    const destination = await shown(page);
    await page.goBack({ timeout: 15_000 }).catch(() => undefined);
    await settle(page);
    for (let tries = 0; tries < 20 && destination !== source && (await shown(page)) === destination; tries += 1) await page.waitForTimeout(500);
    if (destination !== source && (await shown(page)) === destination) fault('no way back', [...path, on.name, 'Back'], `After a jump within ${here.pathname}, Back from another page changes the address and still shows that other page`);
  };

  const follow = async (key: string, control: Seen): Promise<void> => {
    const url = new URL(control.href!, page.url());
    const address = url.href.slice(url.origin.length);
    const path = pathTo(key);
    if (!claim(walk.as, walk.width, 'link', address)) { report.elsewhere += 1; return; }
    const kind = kindOfLink(url.href, walk.origin, walk.routes);
    const full = Array.from({ length: LINKS_FOLLOWED }, (_, i) => i).some((i) => claim(walk.as, walk.width, 'kind', kind, String(i)));
    const wrong = await (walk.ask ?? ((asked: URL) => wrongWithAddress(page, asked)))(url);
    if (wrong) { fault(wrong === 'is not found' || wrong.includes('404') ? 'not found' : wrong.startsWith('sends') ? 'sent away' : 'error', path, `${address} ${wrong}`); report.followed.push(address); return; }
    if (!full) { report.asked.push(address); return; }

    const from = page.url();
    const source = await shown(page);
    const errors = walk.problems.length;
    const samePlace = url.href === from || (url.pathname + url.search === new URL(from).pathname + new URL(from).search && Boolean(url.hash));
    const before = await page.evaluate(pageAsRead);
    const moves = !control.newTab && !samePlace;
    const pressLink = async (link: Seen) => {
      const result = await press(link);
      // A page can take a while to answer. Until it has had its fifteen seconds, nothing yet is not nothing.
      if (moves && result?.length === 0) await page.waitForURL((now) => now.href !== from, { timeout: 15_000 }).then(() => result.push('moved'), () => undefined);
      return result;
    };
    let since = Date.now();
    let did = await pressLink(control);
    if (did === null || (did.length === 0 && url.href !== from)) {
      // Once more on a page just opened, so one slow moment is not called a fault.
      const again = (await open(known.get(key)!.steps)) ? keyed(await read(page)).find((one) => one.key === key) : undefined;
      since = Date.now();
      did = again ? await pressLink(again.control) : did;
    }
    report.followed.push(address);
    if (did === null) return fault('cannot be pressed', path, `${label(control)}: something is over it, or it moved away`, stopped);
    if (did.length === 0 && url.href !== from) return fault('does nothing', path, `${label(control)}: nothing changed`, moves ? await heldUp(page, since, url) : undefined);
    if (moves) {
      await page.waitForURL((now) => now.href !== from, { timeout: 15_000 }).catch(() => undefined);
      if (page.url() === from && valueWasUsed(await page.evaluate(pageAsRead), before, before)) {
        opened = key; // It opens here instead, as a figure on Australian Economy does on a laptop. What it opened is walked next.
        return;
      }
      if (page.url() === from) return fault('does nothing', path, `${label(control)}: still on the same page after 15 seconds`, await heldUp(page, since, url));
      await arrived(path, url);
      errorsSince(errors, path);
      const destination = await shown(page);
      await page.goBack({ timeout: 15_000 }).catch(() => undefined);
      await settle(page);
      for (let tries = 0; tries < 20 && destination !== source && (await shown(page)) === destination; tries += 1) await page.waitForTimeout(500);
      const back = new URL(page.url());
      if (back.pathname !== new URL(from).pathname) {
        fault('no way back', path, `Back from ${address} goes to ${back.pathname}, not ${new URL(from).pathname}`);
        await open([]);
      } else if (destination !== source && (await shown(page)) === destination) {
        fault('no way back', path, `Back from ${address} changes the address and still shows the same page`);
        await open([]);
      }
      opened = null;
    }
    if (samePlace && url.href !== from) {
      if (SKIPS.test(control.name) && !(await hasTheKeyboard(page, decodeURIComponent(url.hash.slice(1))))) fault('does nothing', path, `${label(control)}: the keyboard did not go to ${url.hash}`);
      // A reader who jumps down a page, follows a link and presses Back expects the page they jumped on.
      if (claim(walk.as, walk.width, 'jump', SKIPS.test(control.name) ? 'skip' : kind)) await backToAJump(path, source);
      await open([]); // Whatever that did to the way back is judged once, here, and not again on every link that follows.
    }
    if (url.search || url.hash) {
      const ignored = await ignoredValue(walk, url);
      if (ignored) fault('value ignored', path, ignored);
    }
  };

  /** Everything in the sheet has been pressed: there must be a way out that a finger can use. */
  const leave = async (title: string, now: { key: string; control: Seen }[]) => {
    const path = pathTo(opened);
    const first = !checkedDialogs.has(title);
    checkedDialogs.add(title);
    const closers = now.filter(({ control }) => control.closes && !control.disabled);
    for (const { key } of closers) known.get(key)!.state = 'done';
    const gone = async () => { await page.waitForTimeout(500); return (await read(page)).dialog !== title; };
    // The first time a sheet is met, every button that should close it is tried: a working Close must not hide a dead Done.
    const from = opened;
    const dead: { control: Seen; covered: string | null }[] = [];
    let closes = false;
    let out = false;
    for (const { key, control } of closers) {
      if (out && !(from !== null && (await open([...known.get(from)!.steps, from])) && (await read(page)).dialog === title)) {
        report.skipped.push({ control: `${label(control)} in "${title}"`, why: 'the sheet did not open a second time' });
        continue;
      }
      const why = whyNotPressed(control, start, walk.origin);
      const there = why ? undefined : keyed(await read(page)).find((one) => one.key === key);
      if (!there) {
        out = false;
        if (first) report.skipped.push({ control: `${label(control)} in "${title}"`, why: why ?? 'gone when the walk came back to it' });
        continue;
      }
      let did = await press(there.control);
      if (!did?.length) did = await press(there.control); // Once more, so one slow moment is not called a fault.
      if (first) report.pressed.push(`${label(control)} in "${title}"`);
      if (!did?.length) dead.push({ control, covered: did === null ? stopped : null });
      out = await gone();
      closes ||= out;
      if (out && !first) return;
    }
    if (closes) {
      for (const { control, covered } of first ? dead : []) {
        if (covered !== null) fault('cannot be pressed', [...path, control.name], `${label(control)} in "${title}": something is over it, or it moved away`, covered);
        else fault('does nothing', [...path, control.name], `${label(control)} in "${title}": nothing changed`);
      }
      if (!out) await open([]);
      return;
    }
    // No button closed it. Outside the sheet is the other thing a finger can press; Escape needs a keyboard.
    await page.mouse.click(4, 4);
    if (await gone()) return;
    if (first) fault('no way out', path, `"${title}" does not close${closers.length ? ' with its own button' : ': it has no close button'}, and pressing outside it does nothing`);
    await open([]);
  };

  page.on('response', (answer) => {
    const url = new URL(answer.url());
    if (answer.status() === 503 && answer.request().method() === 'GET' && url.origin === walk.origin) walk.problems.push(`${url.pathname} could not be read (503)`);
  });
  requestsOf(page); // Counting starts before the first request, or that one would never be waited for.
  const errors = walk.problems.length;
  const answer = await page.goto(start);
  if (!answer || answer.status() >= 400) fault('error', [start], `${start} answers ${answer?.status() ?? 'nothing'}`);
  await arrived([start]);
  errorsSince(errors, [start]);
  report.pressed = [];
  const here = new URL(page.url());
  if (here.pathname !== new URL(start, walk.origin).pathname) {
    // It is another page's address, and that page has a walk of its own. Only the pages named in rules.ts may do this.
    report.sentTo = here.pathname;
    if (!maySendOn(walk.as, start, here.pathname)) fault('sent away', [start], `${start} sends the ${walk.as} reader to ${here.pathname}`);
    return;
  }

  for (;;) {
    if (Date.now() > deadline) {
      const left = [...known.values()].filter((one) => one.state === 'todo');
      if (left.length) fault('not finished', [start], `${left.length} controls were not reached in ${walk.minutes ?? 9} minutes, the first: ${label(left[0].control)}`);
      else if (known.size === 0) fault('not finished', [start], `nothing on ${start} was reached in ${walk.minutes ?? 9} minutes`);
      break;
    }
    if (new URL(page.url()).pathname !== here.pathname) {
      // The last press moved the reader a moment after it was judged. It is an arrival like any other.
      await arrived(pathTo(opened));
      await open([]);
      continue;
    }
    const { reading, now } = await look();
    const next = now.find(({ key, control }) => known.get(key)!.state === 'todo' && !control.closes && !control.chosen) ?? null;
    if (!next) {
      if (reading.dialog) { await leave(reading.dialog, now); opened = null; continue; }
      const waiting = [...known.entries()].find(([, one]) => one.state === 'todo' && !one.control.chosen && one.tries < 2);
      if (!waiting) break;
      const [key, one] = waiting;
      one.tries += 1;
      const there = (await open(one.steps)) && keyed(await read(page)).some((found) => found.key === key);
      if (!there && one.tries >= 2) { one.state = 'done'; report.skipped.push({ control: label(one.control), why: whyNotPressed(one.control, start, walk.origin) ?? 'gone when the walk came back to it' }); }
      continue;
    }

    const { key, control } = next;
    const entry = known.get(key)!;
    entry.state = 'done';
    doing.path = pathTo(key);
    const why = whyNotPressed(control, start, walk.origin) ?? (control.disabled ? 'switched off on the page at that moment' : null);
    if (why) { report.skipped.push({ control: label(control), why }); continue; }
    if (control.href !== undefined) { await follow(key, control); continue; }
    if (control.shared && !claim(walk.as, walk.width, 'shared', control.role, control.name)) { report.elsewhere += 1; continue; }
    const kind = control.row ? `${reading.dialog ?? ''}|${control.role}|${control.row}` : key;
    perKind.set(kind, (perKind.get(kind) ?? 0) + 1);
    if (perKind.get(kind)! > ROWS_PRESSED) { report.alike[label(control)] = (report.alike[label(control)] ?? 0) + 1; continue; }

    const errorsBefore = walk.problems.length;
    let did = await press(control);
    if (did === null || did.length === 0) {
      const again = (await open(entry.steps)) ? keyed(await read(page)).find((one) => one.key === key) : undefined;
      if (again && !again.control.chosen) did = await press(again.control);
    }
    report.pressed.push(label(control));
    const path = pathTo(key);
    if (did === null) { fault('cannot be pressed', path, `${label(control)}: something is over it, or it moved away`, stopped); continue; }
    if (did.length === 0) {
      if (errorsSince(errorsBefore, path)) continue;
      if ((walk.sample ?? isSampleButton)(start, control)) report.samples.push(control.name);
      else fault('does nothing', path, `${label(control)}: nothing changed`);
      continue;
    }
    // What it opened may still be asking for what it shows ("Checking for a model" in Ask Lyra). Read it once it knows.
    await settle(page);
    if (new URL(page.url()).pathname !== here.pathname) {
      await arrived(path);
      errorsSince(errorsBefore, path);
      await open([]);
      continue;
    }
    const wrong = await wrongWith(page);
    if (wrong) { fault('error', path, `${start} ${wrong}`); await open([]); continue; }
    errorsSince(errorsBefore, path);
    opened = key;
  }
  for (const one of known.values()) if (one.state === 'todo') report.skipped.push({ control: label(one.control), why: one.control.closes ? 'closes a sheet the walk had already left' : 'already chosen, and nothing else in its group could be' });
}
