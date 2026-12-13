#!/usr/bin/env node
// "New sentences, new lines" (lyra-ux/PATTERNS.md): finds reader copy that runs two sentences into
// one string or one block of JSX text. Each join between two sentences counts once. It also counts
// builder talk in screen copy. tests/sentence-lines.json and tests/builder-talk.json hold what was
// there when each rule arrived; a list may only shrink.
// scripts/lib/__tests__/sentence-lines.test.mjs runs this over the tree in CI.
//
//   node scripts/check-sentence-lines.mjs            counts by area, and any file off the list
//   node scripts/check-sentence-lines.mjs --write    lower the list to today's counts (never raises)
//   node scripts/check-sentence-lines.mjs --file p   each join in one file, with its line
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const LIST = path.join(ROOT, "tests/sentence-lines.json");

/** Not reader copy: tests, model prompts, eval cases, generated content, the release notes. */
export const EXCLUDED = [
  /(^|\/)__tests__\//,
  /\.(test|spec)\.tsx?$/,
  /\.d\.ts$/,
  /^src\/test\//,
  /^src\/lib\/version\.ts$/,
  /^src\/lib\/generated\//,
  // Words written for a model to read, not a person.
  /^src\/lib\/ai\/(prompts?|eval|evals|golden)(\/|[-.])/,
  /^src\/lib\/ai\/(system-prompt|chat-context|run-agent|user-context|card-grounding|tools\/index|guardrails\/injection)\.ts$/,
  /(^|\/)(prompt|prompts|golden|fixtures)(\/|\.tsx?$|-)/,
  // Legal pages are documents, not notices: they stay out of both rules.
  /^src\/app\/(privacy|terms|disclaimer|support)\//,
];

export const BUILDER_LIST = path.join(ROOT, "tests/builder-talk.json");
/** Words for whoever builds Lyra, not whoever reads it: where data is kept and how it is worked out. */
const BUILDER = /\b(Supabase|Langfuse|Vercel|GitHub Actions|deterministic|this build|the worker|database|backend|server-side|server side|env(ironment)? var(iable)?s?|localStorage|deployment|migration|cron)\b/gi;
/** Where that talk belongs: the how-it-works page and what draws it. */
export const BUILDER_HOME = [/^src\/components\/HowLyraWorks\.tsx$/, /^src\/app\/account\/how-it-works\//];
/** Only words in running text count: "supabase" as a mode name or an import is code. */
export const builderWords = (text) => (/\S\s+\S+\s+\S/.test(text.trim()) ? (text.match(BUILDER) ?? []).length : 0);

// An end mark, a space, a capital: "Vivacity.ai" and "$5.50" are one piece.
const JOIN = /[a-z0-9)%"'’\]][.!?]["'’”)]? +(?=[A-Z"“])/g;
// Full stops that end a short form, not a sentence.
const SHORT_FORMS = /(?:\b(?:e\.g|i\.e|vs|approx|etc|Mr|Mrs|Dr|St|No|U\.S|a\.m|p\.m))$/i;
/** A {value} stands in the text as a word that can end one sentence or start the next. */
const VALUE = "Xx";
/** Elements that sit inside a sentence; their words belong to the text around them. */
const INLINE = new Set(["a", "Link", "strong", "em", "b", "i", "span", "code", "abbr", "kbd", "mark", "small", "sup", "sub"]);
/** Attributes that are never drawn as lines. */
const UNSEEN_ATTRIBUTES = /^(className|class|style|d|href|src|alt|aria-.*|data-.*)$/;

export function joins(text) {
  let count = 0;
  for (const match of text.matchAll(JOIN)) {
    const before = text.slice(0, match.index + 1);
    if (SHORT_FORMS.test(before)) continue;
    // "1. Scan" and "{index + 1}. Scan" are step numbers.
    if (/^\s*(\d+|Xx)$/.test(before)) continue;
    count += 1;
  }
  return count;
}

const tagName = (node, file) =>
  ts.isJsxElement(node) ? node.openingElement.tagName.getText(file) : ts.isJsxSelfClosingElement(node) ? node.tagName.getText(file) : "";

/** The words an expression draws, when they can be read from the source. */
function expressionText(node) {
  if (!node) return "";
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((span) => VALUE + span.literal.text).join("");
  return VALUE;
}

function jsxText(node, file) {
  let text = "";
  for (const child of node.children) {
    if (ts.isJsxText(child)) text += child.text.replace(/\s+/g, " ");
    else if (ts.isJsxExpression(child)) {
      const inner = child.expression;
      // A condition that draws elements or words is scanned where it stands, not as a word here.
      if (inner && (ts.isConditionalExpression(inner) || ts.isBinaryExpression(inner)) && /<|["'`]/.test(inner.getText(file))) text += "\n";
      else text += expressionText(inner);
    } else if (INLINE.has(tagName(child, file))) text += ts.isJsxElement(child) ? jsxText(child, file) : VALUE;
    else text += "\n";
  }
  return text;
}

/** Every join in one file, with the line it starts on. */
export function scanText(fileName, source, measure = joins) {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, fileName.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = [];
  const note = (node, text) => {
    const count = measure(text);
    if (count) found.push({ line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1, count, text: text.trim() });
  };
  const visit = (node, counted) => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
    if (ts.isCallExpression(node) && /^console\./.test(node.expression.getText(file))) return;
    if (ts.isJsxAttribute(node) && UNSEEN_ATTRIBUTES.test(node.name.getText(file))) return;
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
      // An inline element inside a block was already read as part of the block's text.
      const inline = INLINE.has(tagName(node, file)) && counted;
      if (!inline) note(node, jsxText(node, file));
      if (ts.isJsxElement(node)) visit(node.openingElement, false);
      for (const child of node.children) {
        if (ts.isJsxText(child)) continue;
        if (ts.isJsxExpression(child) && child.expression && ts.isStringLiteralLike(child.expression)) continue;
        visit(child, ts.isJsxElement(child));
      }
      return;
    }
    if (ts.isStringLiteralLike(node)) return note(node, node.text);
    if (ts.isTemplateExpression(node)) note(node, expressionText(node));
    ts.forEachChild(node, (child) => visit(child, false));
  };
  visit(file, false);
  return found;
}

export function sourceFiles(root = ROOT) {
  return readdirSync(path.join(root, "src"), { recursive: true })
    .map((name) => `src/${String(name).split(path.sep).join("/")}`)
    .filter((name) => /\.tsx?$/.test(name) && !EXCLUDED.some((rule) => rule.test(name)))
    .sort();
}

/** file -> count, for every file that has any. */
export function scanTree(root = ROOT, measure = joins, skip = []) {
  const counts = {};
  for (const name of sourceFiles(root)) {
    if (skip.some((rule) => rule.test(name))) continue;
    const total = scanText(name, readFileSync(path.join(root, name), "utf8"), measure).reduce((sum, hit) => sum + hit.count, 0);
    if (total) counts[name] = total;
  }
  return counts;
}

export const readList = (list = LIST) => (existsSync(list) ? JSON.parse(readFileSync(list, "utf8")) : {});

/** The two rules, each with its own list that may only shrink. */
export const RULES = [
  { name: "joined sentences", list: LIST, scan: (root) => scanTree(root), measure: joins },
  { name: "builder talk", list: BUILDER_LIST, scan: (root) => scanTree(root, builderWords, BUILDER_HOME), measure: builderWords },
];

/** What differs from the list: more than allowed is a new break of the rule, less must be recorded. */
export function compare(counts, list) {
  const over = [];
  const under = [];
  for (const name of new Set([...Object.keys(counts), ...Object.keys(list)])) {
    const now = counts[name] ?? 0;
    const allowed = list[name] ?? 0;
    if (now > allowed) over.push({ name, now, allowed });
    if (now < allowed) under.push({ name, now, allowed });
  }
  return { over, under };
}

export const AREAS = [
  ["setup and settings", /onboarding|setup|settings|account|preference|welcome|\/auth/i],
  ["chat and Today", /chat|today|ask|brief|updates|messages|assistant/i],
  ["portfolio and ticker pages", /portfolio|ticker|holding|trade|watchlist|position/i],
  ["the rest", /./],
];

export function byArea(counts) {
  const totals = AREAS.map(([name]) => ({ name, files: 0, joins: 0 }));
  for (const [file, count] of Object.entries(counts)) {
    const at = AREAS.findIndex(([, rule]) => rule.test(file));
    totals[at].files += 1;
    totals[at].joins += count;
  }
  return totals;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [flag, target] = process.argv.slice(2);
  let failed = false;
  for (const rule of RULES) {
    if (flag === "--file") {
      for (const hit of scanText(target, readFileSync(path.join(ROOT, target), "utf8"), rule.measure)) console.log(`${target}:${hit.line} ${rule.name} (${hit.count}) ${hit.text.slice(0, 200)}`);
      continue;
    }
    const counts = rule.scan(ROOT);
    const { over, under } = compare(counts, readList(rule.list));
    if (flag === "--write") {
      if (existsSync(rule.list) && over.length) {
        console.error(`Not written: the ${rule.name} list may only shrink. New:`);
        for (const item of over) console.error(`  ${item.name}: ${item.now} (allowed ${item.allowed})`);
        process.exit(1);
      }
      writeFileSync(rule.list, `${JSON.stringify(counts, null, 2)}\n`);
    }
    console.log(`${rule.name}: ${Object.keys(counts).length} files, ${Object.values(counts).reduce((a, b) => a + b, 0)}`);
    for (const area of byArea(counts)) console.log(`  ${area.name}: ${area.files} files, ${area.joins}`);
    if (flag !== "--write" && (over.length || under.length)) {
      failed = true;
      for (const item of [...over, ...under]) console.log(`  ${item.name}: ${item.now} (list says ${item.allowed})`);
    }
  }
  if (failed) process.exit(1);
}
