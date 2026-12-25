import { asReturningVisitor, test } from './support';

/**
 * NOT TO MERGE. A measurement, not a check: it asserts nothing. A sheet's cover came out 8px short each way in Safari's
 * engine once the page kept the scroll bar's room as padding on body. This makes a fixed cover on /visual-library, takes
 * the bar away in several ways, and prints the window, the page and the cover after each step, in each engine.
 */
const WAYS = [
  'bar only',
  'pad body',
  'pad html',
  'body margin',
  'body border',
  'body narrower',
  'bar taken on html, pad body',
  'pad body, cover made after',
  'pad body, bar taken a frame later',
  'gutter kept',
  'bar only, nothing read first',
  'bar only, page width read first',
] as const;

for (const way of WAYS) {
  test(`probe cover: ${way}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');
    await page.getByRole('button', { name: 'Remove NVDA', exact: true }).waitFor();
    const seen = await page.evaluate(async (chosen) => {
      const root = document.documentElement;
      const body = document.body;
      const cover = document.createElement('div');
      cover.style.cssText = 'position:fixed;inset:0;z-index:50;margin:0';
      const view = () => ({
        window: [innerWidth, innerHeight],
        page: [root.clientWidth, root.clientHeight],
        scroll: [root.scrollWidth, root.scrollHeight],
        body: Math.round(body.getBoundingClientRect().width * 10) / 10,
        overflow: [getComputedStyle(root).overflowX, getComputedStyle(root).overflowY, getComputedStyle(body).overflowX, getComputedStyle(body).overflowY].join(' '),
      });
      const steps: Array<Record<string, unknown>> = [];
      const note = (what: string) => {
        const at = cover.isConnected ? cover.getBoundingClientRect() : null;
        steps.push({ what, cover: at ? [at.x, at.y, at.width, at.height] : null, ...view() });
      };
      const frames = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
      const quiet = chosen === 'bar only, nothing read first' || chosen === 'bar only, page width read first';
      if (!quiet) note('before');
      const late = chosen === 'pad body, cover made after';
      if (!late) body.append(cover);
      if (!quiet) note('cover in');
      const bar = chosen === 'bar only, nothing read first' ? -1 : innerWidth - root.clientWidth;
      const room = `${bar}px`;
      if (chosen !== 'bar taken on html, pad body' && chosen !== 'pad body, bar taken a frame later') body.style.overflow = 'hidden';
      if (chosen === 'pad body' || late) body.style.paddingRight = room;
      if (chosen === 'pad html') root.style.paddingRight = room;
      if (chosen === 'body margin') body.style.marginRight = room;
      if (chosen === 'body border') body.style.borderRight = `${room} solid transparent`;
      if (chosen === 'body narrower') body.style.width = `calc(100% - ${room})`;
      if (chosen === 'gutter kept') root.style.setProperty('scrollbar-gutter', 'stable');
      if (chosen === 'bar taken on html, pad body') {
        root.style.overflow = 'hidden';
        body.style.paddingRight = room;
      }
      if (chosen === 'pad body, bar taken a frame later') {
        body.style.paddingRight = room;
        note('room only');
        await frames();
        body.style.overflow = 'hidden';
      }
      if (late) body.append(cover);
      note('locked');
      await frames();
      note('two frames on');
      cover.style.display = 'none';
      cover.getBoundingClientRect();
      cover.style.display = '';
      note('cover hidden and shown');
      body.style.paddingRight = '';
      note('body padding off');
      return { bar, steps };
    }, way);
    console.log(`PROBE ${info.project.name} | ${way} | bar ${seen.bar}`);
    for (const step of seen.steps) console.log(`PROBE ${info.project.name} | ${way} | ${JSON.stringify(step)}`);
  });
}

test('probe cover: the sheet itself', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await asReturningVisitor(page);
  await page.goto('/visual-library');
  const state = () =>
    page.evaluate(() => {
      const root = document.documentElement;
      const at = document.querySelector('[role="dialog"][aria-modal="true"]')?.parentElement?.getBoundingClientRect();
      return {
        cover: at ? [at.x, at.y, at.width, at.height] : null,
        window: [innerWidth, innerHeight],
        page: [root.clientWidth, root.clientHeight],
        scroll: [root.scrollWidth, root.scrollHeight],
        style: document.body.style.cssText,
      };
    });
  const say = async (what: string) => console.log(`PROBE ${info.project.name} | sheet | ${what} | ${JSON.stringify(await state())}`);
  await say('before');
  await page.getByRole('button', { name: 'Remove NVDA', exact: true }).click();
  const box = await page.getByRole('dialog', { name: 'Remove NVDA?' }).locator('xpath=..').boundingBox();
  console.log(`PROBE ${info.project.name} | sheet | at once, as the gate measures | ${JSON.stringify(box)}`);
  await say('open');
  await page.evaluate(() => { document.body.style.paddingRight = ''; });
  await say('padding taken off');
  await page.evaluate(() => { document.body.style.paddingRight = '8px'; });
  await say('padding put back');
});
