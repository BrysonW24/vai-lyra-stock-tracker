/**
 * Server code must not call a VALUE it imports from a 'use client' module.
 *
 * In the Next.js App Router, a module marked 'use client' is only reachable from the server as a
 * client reference: a component can be rendered (<Chart />), but a function, constant or hook comes
 * through as a stub that throws "Attempted to call X() from the server" the first time it runs.
 * Unit tests cannot see it, because they import the module directly (or mock it): #167 shipped a
 * server page importing a helper from a client module and crashed on every load while 2,534 tests
 * passed.
 *
 * The check is a static walk, no build: from every server entry (a page, layout, route, template,
 * loading, not-found or default file under src/app that is not itself 'use client'), follow the
 * imports into other server COMPONENT files (.tsx without the directive), and flag a named import from a 'use client' module that is not
 * a component or a type. Plain .ts modules are not walked: a helper there is routinely shared by server
 * and client and may import client functions it never calls on the server, so flagging it would cry wolf.
 * A component is a PascalCase name that is not ALL_CAPS; everything else (a
 * function, hook, constant) is flagged. `import type` and `type X` specifiers are fine.
 */

const EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs'];
const ENTRY = /(^|\/)src\/app\/.*\/?(page|layout|route|template|loading|not-found|default)\.(t|j)sx?$/;

export function isUseClient(source) {
  // The directive must be the first statement; comments and blank lines may come before it.
  const head = source.replace(/^(\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/, '');
  return /^(['"])use client\1/.test(head);
}

/** Named, non-type bindings a file imports from each specifier: Map<specifier, string[]>. */
export function namedImports(source) {
  const out = [];
  const re = /import\s+(type\s+)?(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(source))) {
    if (m[1]) continue; // import type { ... }
    const names = m[2]
      .split(',')
      .map((n) => n.trim())
      .filter((n) => n && !n.startsWith('type '))
      .map((n) => n.split(/\s+as\s+/)[0].trim());
    out.push({ specifier: m[3], names });
  }
  return out;
}

/** Every specifier a file imports (for walking), including side-effect, default, namespace and re-exports. */
export function allSpecifiers(source) {
  const found = new Set();
  const re = /(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(source))) found.add(m[1]);
  return [...found];
}

export function isComponentName(name) {
  return /^[A-Z]/.test(name) && !/^[A-Z0-9_]+$/.test(name);
}

function resolve(files, fromPath, specifier) {
  let base;
  if (specifier.startsWith('@/')) base = `src/${specifier.slice(2)}`;
  else if (specifier.startsWith('.')) {
    const parts = fromPath.split('/').slice(0, -1);
    for (const seg of specifier.split('/')) {
      if (seg === '.') continue;
      if (seg === '..') parts.pop();
      else parts.push(seg);
    }
    base = parts.join('/');
  } else return null;
  for (const candidate of [base, ...EXT.map((e) => base + e), ...EXT.map((e) => `${base}/index${e}`)]) {
    if (files.has(candidate)) return candidate;
  }
  return null;
}

/**
 * files: Map<repo-relative path, source>. Returns [{ file, from, names }] for each server-reachable
 * file that imports a non-component value from a 'use client' module.
 */
export function findViolations(files) {
  const client = new Set([...files].filter(([, src]) => isUseClient(src)).map(([p]) => p));
  const entries = [...files.keys()].filter((p) => ENTRY.test(p) && !client.has(p));
  const seen = new Set();
  const stack = [...entries];
  const violations = [];
  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const source = files.get(file);
    for (const { specifier, names } of namedImports(source)) {
      const target = resolve(files, file, specifier);
      if (!target || !client.has(target)) continue;
      const bad = names.filter((n) => !isComponentName(n));
      if (bad.length) violations.push({ file, from: target, names: bad });
    }
    for (const specifier of allSpecifiers(source)) {
      const target = resolve(files, file, specifier);
      if (target && target.endsWith('.tsx') && !client.has(target) && !seen.has(target)) stack.push(target);
    }
  }
  return violations;
}
