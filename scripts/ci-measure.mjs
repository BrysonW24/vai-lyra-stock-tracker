// TEMPORARY: adds up an import breakdown by library.
import { readFileSync } from 'node:fs';
const sum = new Map();
for (const line of readFileSync(process.argv[2], 'utf8').split('\n')) {
  const m = line.match(/^\s*\u21b3?\s*(\S+)\s+([\d.]+)(ms|s)\s+([\d.]+)(ms|s)/);
  if (!m) continue;
  const at = m[1].lastIndexOf('node_modules/');
  const parts = at < 0 ? [] : m[1].slice(at + 13).split('/');
  const name = at < 0 ? (m[1].includes('...') ? 'shortened name' : 'our own code') : parts[0].startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
  const e = sum.get(name) ?? { self: 0, n: 0 };
  e.self += Number(m[2]) * (m[3] === 'ms' ? 0.001 : 1); e.n += 1; sum.set(name, e);
}
for (const [name, { self, n }] of [...sum].sort((a, b) => b[1].self - a[1].self).slice(0, 25)) console.log(self.toFixed(1).padStart(7), 's', String(n).padStart(6), 'loads', name);
