#!/usr/bin/env node
// Finds the tests that read our own source as text and check the words in it, instead of running
// the code: such a test can pass while the screen is wrong. Ported from the Vivacity SaaS
// (scripts/source-text-tests.mjs); scripts/lib/__tests__/source-text-tests.test.mjs runs it in CI.
//
//   node scripts/source-text-tests.mjs            what is new against the list
//   node scripts/source-text-tests.mjs --write    write the list again (after converting some)
//
// The list is tests/source-text-tests.json: test file, then the name of each such test.
// How a test is found: its body, or a helper or constant it uses in the same file, calls
// readFileSync (or imports a file with ?raw), and the words involved name a .ts or .tsx file or
// the src folder. A helper imported from a test folder of ours that reads source counts too.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const LIST = path.join(ROOT, "tests/source-text-tests.json");

const READS = /\breadFileSync\s*\(|\breadFile\s*\(|\?raw\b/;
// A literal such as "src/x.ts", "../routes/walkthrough.tsx" or join(root, "src").
const NAMES_SOURCE = /\.tsx?(\?raw)?["'`]|["'`](\.\.\/)*src(\/[^"'`]*)?["'`]|\\\.tsx?\$?\//;

/**
 * The text of a test helper a test file imports (a relative path or @/test/), or "" for anything
 * else. Product code and scripts are left out: running them is what a behaviour test does.
 */
export function helperText(fileName, from, root = ROOT) {
  const base = from.startsWith(".")
    ? path.join(path.dirname(fileName), from)
    : from.startsWith("@/test/")
      ? from.replace("@/", "src/")
      : "";
  if (!/\/tests?\//.test(`/${base}`)) return "";
  for (const end of ["", ".ts", ".tsx", ".mjs", ".js", "/index.ts"]) {
    const file = path.join(root, base + end);
    if (/\.(tsx?|m?js)$/.test(file) && existsSync(file)) return readFileSync(file, "utf8");
  }
  return "";
}

/** The names of the tests in one file that read source as text. */
export function sourceTextTests(fileName, text, helper = helperText) {
  // Parsing is the slow part, so only a file that reads, or imports a helper that does, is parsed.
  const readsSource = (words) => READS.test(words) && NAMES_SOURCE.test(words);
  const imported = text.matchAll(/from\s+["']((?:\.|@\/test\/)[^"']*)["']/g);
  if (!READS.test(text) && ![...imported].some(([, from]) => readsSource(helper(fileName, from))))
    return [];
  const file = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

  // Every named helper, constant and raw import, with the block it can be seen from.
  const defined = new Map();
  const define = (name, node) => {
    let scope = node.parent;
    while (scope.parent && !ts.isBlock(scope) && !ts.isSourceFile(scope)) scope = scope.parent;
    defined.set(name, [...(defined.get(name) ?? []), { node, scope }]);
  };
  const tests = [];
  // Names imported from a helper that reads source as text.
  const readers = new Set();
  const noteReaders = (node) => {
    const names = node.importClause?.namedBindings;
    if (!names || node.importClause.isTypeOnly || !ts.isStringLiteral(node.moduleSpecifier)) return;
    if (!readsSource(helper(fileName, node.moduleSpecifier.text))) return;
    if (ts.isNamespaceImport(names)) readers.add(names.name.text);
    else for (const part of names.elements) if (!part.isTypeOnly) readers.add(part.name.text);
  };
  const visit = (node, inTest) => {
    if (ts.isCallExpression(node) && !inTest) {
      const called = node.expression.getText(file);
      const [name] = node.arguments;
      if (
        /^(it|test)(\.(only|skip|concurrent|each|skipIf|runIf)\b[\s\S]*)?$/.test(called) &&
        name &&
        node.arguments.length > 1
      ) {
        tests.push({ name: ts.isStringLiteralLike(name) ? name.text : name.getText(file), node });
        inTest = true;
      }
    }
    if (!inTest) {
      if (ts.isVariableDeclaration(node)) {
        if (ts.isIdentifier(node.name)) define(node.name.text, node);
        else
          for (const part of node.name.elements)
            if (part.name && ts.isIdentifier(part.name)) define(part.name.text, node);
      }
      if (ts.isFunctionDeclaration(node) && node.name) define(node.name.text, node);
      if (ts.isImportDeclaration(node)) noteReaders(node);
      if (ts.isImportDeclaration(node) && /\?raw["']/.test(node.getText(file)))
        if (node.importClause?.name) define(node.importClause.name.text, node);
    }
    ts.forEachChild(node, (child) => visit(child, inTest));
  };
  visit(file, false);

  // The names a piece of code uses; a property's own name (x.source, { source: 1 }) is not one.
  const uses = (node) => {
    const names = new Set();
    const look = (n) => {
      const p = n.parent;
      const isLabel =
        (ts.isPropertyAccessExpression(p) && p.name === n) ||
        (ts.isPropertyAssignment(p) && p.name === n);
      if (ts.isIdentifier(n) && !isLabel) names.add(n.text);
      ts.forEachChild(n, look);
    };
    look(node);
    return names;
  };
  const within = (node, scope) => {
    for (let n = node; n; n = n.parent) if (n === scope) return true;
    return false;
  };
  const reach = (test) => {
    const seen = new Set();
    const queue = [test];
    let words = "";
    let imported = false;
    while (queue.length) {
      const from = queue.pop();
      if (seen.has(from)) continue;
      seen.add(from);
      words += `\n${from.getText(file)}`;
      for (const name of uses(from)) {
        if (readers.has(name)) imported = true;
        for (const d of defined.get(name) ?? []) if (within(from, d.scope)) queue.push(d.node);
      }
    }
    return { words, imported };
  };
  return tests
    .filter(({ node }) => {
      const { words, imported } = reach(node);
      return imported || (READS.test(words) && NAMES_SOURCE.test(words));
    })
    .map(({ name }) => name);
}

/** Every such test in the repository: { "src/test/x.test.ts": ["name", ...] }. */
export function findAll(root = ROOT) {
  const found = {};
  const walk = (dir) => {
    for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory() && entry.name !== "node_modules") walk(rel);
      else if (/\.test\.(tsx?|mjs)$/.test(entry.name)) {
        const names = sourceTextTests(rel, readFileSync(path.join(root, rel), "utf8"));
        if (names.length) found[rel] = names.sort();
      }
    }
  };
  for (const dir of ["src", "tests", "scripts"]) walk(dir);
  return Object.fromEntries(Object.entries(found).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * What was added. Counted per file, so a test that is only renamed does not fail, and a file that
 * lost one does not have to touch the list.
 */
export function added(found, listed) {
  return Object.entries(found).flatMap(([file, names]) => {
    const known = listed[file] ?? [];
    if (names.length <= known.length) return [];
    const fresh = names.filter((name) => !known.includes(name));
    return [{ file, more: names.length - known.length, names: fresh.length ? fresh : names }];
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const found = findAll();
  const total = Object.values(found).flat().length;
  if (process.argv.includes("--write")) {
    writeFileSync(LIST, `${JSON.stringify(found, null, 2)}\n`);
    console.log(`SOURCE-TEXT: wrote ${total} tests in ${Object.keys(found).length} files.`);
  } else {
    const fresh = added(found, JSON.parse(readFileSync(LIST, "utf8")));
    console.log(`SOURCE-TEXT: ${total} tests in ${Object.keys(found).length} files.`);
    for (const { file, more, names } of fresh)
      console.log(`  NEW ${more} in ${file}: ${names.join(" | ")}`);
    process.exit(fresh.length ? 1 : 0);
  }
}
