#!/usr/bin/env node
/**
 * Joins the pages the walk wrote (walk-report/pages) into one report a person can read: pages visited, controls
 * pressed, controls not pressed with why, and each fault with the path that led to it. CI puts it on the run's page.
 * The walk's own tests judge the pages. This fails only when a part did not visit every page, or there is nothing to report.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const cell = (text) => String(text).replace(/\s+/g, ' ').replace(/\|/g, '\\|').replace(/</g, '&lt;');
const sum = (pages, count) => pages.reduce((total, page) => total + count(page), 0);

/** Each part (one reader at one width) that did not report every page the app has, in words. */
export function missingPages(pages, wanted) {
  const parts = new Map();
  for (const page of pages) parts.set(`${page.as}, ${page.width}`, (parts.get(`${page.as}, ${page.width}`) ?? 0) + 1);
  return [...parts].filter(([, count]) => count < wanted).map(([part, count]) => `${part}: ${count} of ${wanted} pages were visited`);
}

export function reportOf(pages, walked = '') {
  const out = ['# No dead ends', ''];
  if (walked) out.push(walked, '');
  const groups = [...new Set(pages.map((page) => `${page.as}, ${page.width}`))].sort();
  out.push('| Reader and width | Pages opened | Pages that send you on | Controls pressed | Links followed | More links asked for | Not pressed | Faults |', '| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const group of groups) {
    const mine = pages.filter((page) => `${page.as}, ${page.width}` === group);
    out.push(`| ${group} | ${mine.length} | ${mine.filter((page) => page.sentTo).length} | ${sum(mine, (page) => page.pressed.length)} | ${sum(mine, (page) => page.followed.length)} | ${sum(mine, (page) => page.asked.length)} | ${sum(mine, (page) => page.skipped.length)} | ${sum(mine, (page) => page.faults.length)} |`);
  }

  // One fault met by both readers at both widths is one thing to mend.
  const faults = new Map();
  for (const page of pages) {
    for (const fault of page.faults) {
      const key = `${fault.what}|${fault.detail}`;
      const known = faults.get(key) ?? { ...fault, page: page.page, seenBy: new Set() };
      known.seenBy.add(`${page.as}, ${page.width}`);
      faults.set(key, known);
    }
  }
  out.push('', `## Faults: ${faults.size}`, '');
  if (faults.size === 0) out.push('None.');
  else out.push('| What | Where | The path taken | Seen by |', '| --- | --- | --- | --- |');
  for (const fault of [...faults.values()].sort((a, b) => a.what.localeCompare(b.what) || a.page.localeCompare(b.page))) {
    out.push(`| ${cell(fault.what)} | ${cell(fault.detail)} | ${cell(fault.path.join(' > '))} | ${fault.seenBy.size === groups.length ? 'everyone' : cell([...fault.seenBy].join('; '))} |`);
  }

  const skipped = new Map();
  for (const page of pages) {
    for (const { control, why } of page.skipped) {
      const controls = skipped.get(why) ?? new Map();
      controls.set(control, (controls.get(control) ?? new Set()).add(page.page));
      skipped.set(why, controls);
    }
  }
  out.push('', '## Not pressed, and why', '');
  for (const [why, controls] of [...skipped].sort(([a], [b]) => a.localeCompare(b))) {
    out.push(`<details><summary>${cell(why)}: ${controls.size}</summary>`, '');
    for (const [control, on] of [...controls].sort(([a], [b]) => a.localeCompare(b))) out.push(`- ${cell(control)} on ${[...on].slice(0, 3).join(', ')}${on.size > 3 ? ` and ${on.size - 3} more` : ''}`);
    out.push('', '</details>');
  }

  const samples = [...new Set(pages.flatMap((page) => page.samples.map((name) => `${cell(name)} on ${page.page}`)))].sort();
  out.push('', `## Sample parts, wired to nothing on purpose: ${samples.length}`, '', 'Only these, by name, on these pages (SAMPLE_BUTTONS in tests/walk/rules.ts). Any other button that does nothing is a fault.', '');
  for (const sample of samples) out.push(`- ${sample}`);

  const stopped = new Map();
  for (const page of pages) for (const write of page.stopped) stopped.set(write, (stopped.get(write) ?? new Set()).add(page.page));
  out.push('', `## Asked to save, and stopped in the browser: ${stopped.size}`, '');
  for (const [write, on] of [...stopped].sort(([a], [b]) => a.localeCompare(b))) out.push(`- ${cell(write)} from ${[...on].slice(0, 3).join(', ')}${on.size > 3 ? ` and ${on.size - 3} more` : ''}`);

  const alike = sum(pages, (page) => Object.values(page.alike).reduce((a, b) => a + b, 0));
  out.push('', '## How it counts', '',
    `- A link met on many pages is followed once for each reader and width (${sum(pages, (page) => page.elsewhere)} meetings were repeats).`,
    `- Of each kind of link, three are opened in full. For the rest ("More links asked for") the server is asked for the page and must have it.`,
    `- In a list, the controls of the first two rows are pressed. ${alike} more were in rows that look the same.`,
    '- Every write is stopped in the browser, so nothing is sent, saved or deleted. Accounts and rows are made up.', '');
  return out.join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const folder = 'walk-report/pages';
  const files = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.json')) : [];
  if (files.length === 0) {
    console.error('No page was walked, so there is nothing to report.');
    process.exit(1);
  }
  const pages = files.sort().map((name) => JSON.parse(readFileSync(`${folder}/${name}`, 'utf8')));
  const wanted = 'walk-report/wanted.json';
  const missing = existsSync(wanted) ? missingPages(pages, JSON.parse(readFileSync(wanted, 'utf8')).pages) : ['the walk did not say how many pages the app has'];
  const report = [reportOf(pages, process.env.WALKED), ...missing.map((line) => `**Not complete.** ${line}.`)].join('\n');
  writeFileSync('walk-report/REPORT.md', report);
  console.log(report);
  if (missing.length) {
    console.error(missing.join('\n'));
    process.exitCode = 1;
  }
}
