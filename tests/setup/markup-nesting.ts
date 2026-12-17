/**
 * Does this server-rendered HTML survive a browser's parser unchanged?
 *
 * A <div> inside a <p>, a <tr> straight inside a <table>, a link inside a link, a button inside a
 * button: the parser re-builds each of these differently from what React rendered, so hydration
 * fails with React error 418 (it was a div badge in a paragraph on /tickers/[symbol]). React's own
 * output is well formed, so every element's parent as WRITTEN is what React meant; the parent after
 * a parse is what the browser will hand React. Any difference is the bug.
 *
 * Use it from a jsdom test (the parse needs `document`):
 *
 *   // @vitest-environment jsdom
 *   import { expectParsesBack } from '../../../tests/setup/markup-nesting';
 *   expectParsesBack(renderToString(<Thing />));
 *
 * `nestingDifferences` returns the differences instead of asserting, for a page-sized string.
 */
import { expect } from 'vitest';

const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const RAW_TEXT = /^(script|style|template|textarea|title)$/;
/** The parser adds these itself on a whole document or a table; they are not React's bug. */
const IMPLIED = new Set(['html>head', 'html>body', 'table>tbody', 'root>html']);

export type ParentTag = `${string}>${string}`;

/** parent>tag for every element, as the markup writes it. */
export function writtenParents(html: string, top = 'root'): ParentTag[] {
  const out: ParentTag[] = [];
  const stack: string[] = [];
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<(script|style|template|textarea|title)\b[^>]*>[\s\S]*?<\/\1>|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*?(\/?)>/g)) {
    if (m[0].startsWith('<!--') || m[1]) continue;
    const tag = m[3].toLowerCase();
    if (m[2]) {
      const at = stack.lastIndexOf(tag);
      if (at >= 0) stack.length = at;
      continue;
    }
    out.push(`${stack[stack.length - 1] ?? top}>${tag}`);
    if (!VOID.has(tag) && !m[4]) stack.push(tag);
  }
  return out;
}

/** parent>tag for every element after a browser's parser has had its way. */
export function parsedParents(html: string): ParentTag[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: ParentTag[] = ['root>html'];
  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      const tag = child.tagName.toLowerCase();
      if (RAW_TEXT.test(tag)) continue;
      out.push(`${el.tagName.toLowerCase()}>${tag}`);
      walk(child);
    }
  };
  walk(doc.documentElement);
  return out;
}

/** React's streaming puts each late table row in its own hidden <table>; the parser's tbody there is expected. */
const STREAM_ROW_WRAPPER = /<table hidden>(<tr id="S:[^"]*">)/g;

/** Every parent>tag whose count changed in the parse, e.g. "p>div written 3, parsed 0". Empty when it parses back. */
export function nestingDifferences(html: string): string[] {
  const clean = html.replace(STREAM_ROW_WRAPPER, '<table hidden><tbody>$1').replace(/(<tr id="S:[^"]*">[\s\S]*?<\/tr>)<\/table>/g, '$1</tbody></table>');
  const count = (list: ParentTag[]) => {
    const map = new Map<string, number>();
    for (const key of list) map.set(key, (map.get(key) ?? 0) + 1);
    return map;
  };
  // A fragment parses into <body>; a whole document starts at <html>.
  const written = count(writtenParents(clean, /<html[\s>]/i.test(clean) ? 'root' : 'body'));
  const parsed = count(parsedParents(clean));
  const out: string[] = [];
  for (const key of new Set([...written.keys(), ...parsed.keys()])) {
    if (IMPLIED.has(key)) continue;
    if ((written.get(key) ?? 0) !== (parsed.get(key) ?? 0)) out.push(`${key} written ${written.get(key) ?? 0}, parsed ${parsed.get(key) ?? 0}`);
  }
  return out;
}

/** Same check, in order: stricter for a small fragment, where it also catches a move without a count change. */
export function expectParsesBack(html: string): void {
  const host = document.createElement('div');
  host.innerHTML = html;
  const parsed: ParentTag[] = [];
  const walk = (el: Element, parent: string) => {
    for (const child of Array.from(el.children)) {
      const tag = child.tagName.toLowerCase();
      // writtenParents skips these (an svg <title>, a <style>), so both sides must.
      if (RAW_TEXT.test(tag)) continue;
      parsed.push(`${parent}>${tag}`);
      walk(child, tag);
    }
  };
  walk(host, 'root');
  expect(parsed).toEqual(writtenParents(html));
}
