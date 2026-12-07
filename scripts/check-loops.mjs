#!/usr/bin/env node
/**
 * LOOPS.md has to match what exists. Its register lists every database table and every scheduled
 * job with the loop it belongs to (or "none" and why). Red when:
 *   - a table or job exists and the register has no row for it
 *   - the register names a table or job that no longer exists
 *   - a row points at a loop the loop map does not have, or says "none" without a reason
 *   - the document names a workflow file that does not exist
 * Tables are read from sql/ and supabase/migrations; jobs are .github/workflows/*.yml and the
 * crons in vercel.json (written `vercel:<path>`).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();

function sqlFiles() {
  return ['sql', 'supabase/migrations'].flatMap((dir) =>
    readdirSync(join(root, dir)).filter((f) => f.endsWith('.sql')).sort().map((f) => join(root, dir, f)),
  );
}

function tables() {
  const found = new Set();
  const statement = /\b(create\s+table\s+(?:if\s+not\s+exists\s+)?|drop\s+table\s+(?:if\s+exists\s+)?|alter\s+table\s+(?:if\s+exists\s+)?(?=[\w."]+\s+rename\s+to\b))(?:public\.)?"?([a-z_0-9]+)"?(?:\s+rename\s+to\s+"?([a-z_0-9]+))?/gi;
  for (const file of sqlFiles()) {
    const sql = readFileSync(file, 'utf8').replace(/--[^\n]*/g, '');
    for (const [, verb, name, renamed] of sql.matchAll(statement)) {
      if (/^create/i.test(verb)) found.add(name.toLowerCase());
      else if (/^drop/i.test(verb)) found.delete(name.toLowerCase());
      else if (renamed) {
        found.delete(name.toLowerCase());
        found.add(renamed.toLowerCase());
      }
    }
  }
  return found;
}

const workflows = () => new Set(readdirSync(join(root, '.github/workflows')).filter((f) => /\.ya?ml$/.test(f)));

function jobs() {
  const all = workflows();
  const vercel = join(root, 'vercel.json');
  if (existsSync(vercel)) for (const cron of JSON.parse(readFileSync(vercel, 'utf8')).crons ?? []) all.add(`vercel:${cron.path}`);
  return all;
}

const doc = readFileSync(join(root, 'LOOPS.md'), 'utf8');
const problems = [];
const loops = new Set([...doc.matchAll(/^\| (\d+[a-z]?) \|/gm)].map((m) => m[1]));

function register(kind, real) {
  const block = doc.split(`<!-- loops-${kind}:start -->`)[1]?.split(`<!-- loops-${kind}:end -->`)[0];
  if (block === undefined) {
    problems.push(`LOOPS.md has no ${kind} register (<!-- loops-${kind}:start --> ... end)`);
    return 0;
  }
  const listed = new Set();
  for (const [, name, loop, note] of block.matchAll(/^\| `([^`]+)` \| ([^|]*?) \| ([^|]*?) \|$/gm)) {
    if (listed.has(name)) problems.push(`${kind}: ${name} is listed twice`);
    listed.add(name);
    if (!real.has(name)) problems.push(`${kind}: LOOPS.md names ${name}, which does not exist`);
    if (loop === 'none') {
      if (!note) problems.push(`${kind}: ${name} says "none" without saying why`);
    } else {
      for (const id of loop.split(',').map((x) => x.trim())) {
        if (!loops.has(id)) problems.push(`${kind}: ${name} points at loop "${id}", which the loop map does not have`);
      }
    }
  }
  for (const name of real) if (!listed.has(name)) problems.push(`${kind}: ${name} exists but has no row in LOOPS.md`);
  return listed.size;
}

const tableRows = register('tables', tables());
const jobRows = register('jobs', jobs());
const files = workflows();
for (const [, name] of doc.matchAll(/\b([a-z0-9][a-z0-9-]*\.yml)\b/g)) {
  if (!files.has(name)) problems.push(`LOOPS.md mentions ${name}, which is not a workflow`);
}

if (problems.length) {
  console.error(`[loops] FAIL\n  ${[...new Set(problems)].join('\n  ')}`);
  process.exit(1);
}
console.log(`[loops] OK - ${tableRows} tables and ${jobRows} scheduled jobs each have a loop or a reason`);
