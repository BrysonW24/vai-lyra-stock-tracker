/**
 * Release notes: one small file per pull request in release-notes/, so two pull requests never
 * edit the same release lines. `npm run release:stamp` turns the waiting notes into RELEASES
 * entries on main. Pure functions only; the scripts own git and the file system.
 */

export const NOTES_DIR = 'release-notes';

/** True for a release note file: release-notes/<name>.json. */
export function isNotePath(path) {
  return /^release-notes\/[^/]+\.json$/.test(path);
}

const KEYS = ['title', 'highlights', 'bump'];
const BUMPS = ['minor', 'patch'];

/** A note line: one non-empty line the changelog writer and its parser can both carry. */
function lineProblem(label, value) {
  if (typeof value !== 'string' || !value.trim()) return `${label} must be a non-empty string`;
  if (/[\r\n]/.test(value)) return `${label} must be a single line`;
  if (value.includes('\u2014')) return `${label} has an em dash; use a plain hyphen`;
  // `npm run release` reads highlights up to the first closing square bracket.
  if (value.includes(']')) return `${label} has a "]", which the changelog parser cannot carry`;
  return null;
}

/** Parse and check one note. Returns { note, errors }; note is null when there are errors. */
export function parseNote(text, path = 'release note') {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { note: null, errors: [`${path}: not valid JSON (${error.message})`] };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { note: null, errors: [`${path}: must be a JSON object`] };
  }
  const errors = [];
  for (const key of Object.keys(raw)) if (!KEYS.includes(key)) errors.push(`unknown key "${key}"`);
  errors.push(lineProblem('title', raw.title));
  if (!Array.isArray(raw.highlights) || raw.highlights.length === 0) {
    errors.push('highlights must be a list with at least one line');
  } else {
    raw.highlights.forEach((line, i) => errors.push(lineProblem(`highlights[${i}]`, line)));
  }
  if (raw.bump !== undefined && !BUMPS.includes(raw.bump)) errors.push('bump must be "minor" or "patch"');
  const found = errors.filter(Boolean).map((e) => `${path}: ${e}`);
  if (found.length) return { note: null, errors: found };
  return { note: { title: raw.title, highlights: raw.highlights, bump: raw.bump ?? 'minor' }, errors: [] };
}

/** The version after `previous`: the next minor, or the next patch. */
export function nextVersion(previous, bump = 'minor') {
  const [major, minor, patch] = previous.split('.').map(Number);
  return bump === 'patch' ? `${major}.${minor}.${patch + 1}` : `${major}.${minor + 1}.0`;
}

const quote = (text) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

const HEAD_RE = /export const RELEASES[^=]*=\s*\[\n/;

/** version.ts with one new entry at the top of RELEASES. */
export function prependRelease(versionSrc, { version, date, title, highlights }) {
  const head = versionSrc.match(HEAD_RE);
  if (!head) throw new Error('src/lib/version.ts: could not find the RELEASES array');
  const entry = [
    '  {',
    `    version: ${quote(version)},`,
    `    date: ${quote(date)},`,
    `    title: ${quote(title)},`,
    '    highlights: [',
    ...highlights.map((line) => `      ${quote(line)},`),
    '    ],',
    '  },',
  ].join('\n');
  const at = head.index + head[0].length;
  return `${versionSrc.slice(0, at)}${entry}\n${versionSrc.slice(at)}`;
}

/** Every entry of RELEASES as { version, title, highlights }, newest first. */
export function releaseEntries(versionSrc) {
  const unquote = (text) => text.replace(/\\(.)/g, '$1');
  const entry = /version:\s*'([^']+)',\s*date:\s*'[^']+',\s*title:\s*'((?:[^'\\]|\\.)*)',\s*highlights:\s*\[([\s\S]*?)\]/g;
  return [...versionSrc.matchAll(entry)].map(([, version, title, block]) => ({
    version,
    title: unquote(title),
    highlights: [...block.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)].map((m) => unquote(m[1] ?? m[2])),
  }));
}
