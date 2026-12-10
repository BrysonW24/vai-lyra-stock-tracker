#!/usr/bin/env node
/**
 * Server components must not call values imported from 'use client' modules (row 336, audit V2-B29).
 * Logic and the reason: scripts/lib/client-boundary.mjs. Static, no build, runs in CI.
 *
 * Usage:  node scripts/check-client-boundary.mjs
 * Exit:   0 = clean, 1 = a server file imports a function/hook/constant from a client module.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findViolations } from './lib/client-boundary.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', '.next', 'generated']);

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name) || entry.name === '__tests__') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(t|j)sx?$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) {
      out.set(path.relative(ROOT, full).split(path.sep).join('/'), fs.readFileSync(full, 'utf8'));
    }
  }
}

const files = new Map();
walk(path.join(ROOT, 'src'), files);
const violations = findViolations(files);
if (violations.length) {
  console.error('[client-boundary] server code imports values from a "use client" module:');
  for (const v of violations) console.error(`  ${v.file} -> ${v.from}: ${v.names.join(', ')}`);
  console.error('Move the helper to a module without "use client", or render it as a component. A client module\'s functions and constants throw when a server file calls them.');
  process.exit(1);
}
console.log(`[client-boundary] ok - ${files.size} files scanned, no server file imports a value from a "use client" module`);
