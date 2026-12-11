/**
 * What the generators write, as pure functions. `scripts/build-content.mjs` and `scripts/release.mjs`
 * call these to write the files; `scripts/lib/__tests__/release-files.test.mjs` calls the same
 * functions to check the committed files still match, so a hand edit or a skipped generator run
 * fails `npm test` instead of drifting quietly (row 314).
 */

const unq = (s) => (s ?? '').replace(/\\'/g, "'");

/** Every release in src/lib/version.ts RELEASES, newest first: { version, date, title }. */
export function listReleases(versionSrc) {
  return [...versionSrc.matchAll(/version:\s*'([^']+)',\s*\n\s*date:\s*'([^']+)',\s*\n\s*title:\s*'((?:[^'\\]|\\.)*)'/g)]
    .map(([, version, date, title]) => ({ version, date, title: unq(title) }));
}

/** RELEASES[0] with its highlights, as `npm run release` reads it. Null when it cannot be parsed. */
export function newestRelease(versionSrc) {
  const after = versionSrc.slice(versionSrc.indexOf('export const RELEASES'));
  const version = after.match(/\bversion:\s*'([^']+)'/)?.[1];
  const date = after.match(/\bdate:\s*'([^']+)'/)?.[1];
  if (!version || !date) return null;
  const title = unq(after.match(/\btitle:\s*'((?:[^'\\]|\\.)*)'/)?.[1]);
  const hlBlock = after.match(/highlights:\s*\[([\s\S]*?)\]/)?.[1] ?? '';
  const highlights = [...hlBlock.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => unq(m[1]));
  // The previous release (RELEASES[1].version) - the compare base for the changelog link.
  const prevVersion = [...after.matchAll(/\bversion:\s*'([^']+)'/g)][1]?.[1];
  return { version, date, title, highlights, prevVersion };
}

/** The CHANGELOG section `npm run release` inserts for a release. */
export function changelogSection({ version, date, title, highlights }) {
  return (
    `## [${version}] - ${date}\n\n` +
    (title ? `${title}.\n\n` : '') +
    '### Changed\n\n' +
    highlights.map((h) => `- ${h}`).join('\n') +
    '\n\n'
  );
}

export const BUILD_HISTORY_RE = /<!-- BUILD-HISTORY:START[\s\S]*?<!-- BUILD-HISTORY:END -->/;

/** The README "features per build" block, generated from RELEASES. */
export function buildHistoryBlock(versionSrc) {
  const rels = listReleases(versionSrc);
  const rows = [
    'BUILD    DATE        FEATURE THEME',
    '-------  ----------  ' + '-'.repeat(70),
    ...rels.map((r) => `${r.version.padEnd(7)}  ${r.date}  ${r.title}`),
    '',
    `(${rels.length} builds - full per-build highlights in CHANGELOG.md and in-app /whats-new)`,
  ];
  return [
    '<!-- BUILD-HISTORY:START (generated from src/lib/version.ts by scripts/build-content.mjs - do not edit by hand) -->',
    '```text',
    ...rows,
    '```',
    '<!-- BUILD-HISTORY:END -->',
  ].join('\n');
}

/** One content/<domain>.jsonl file compiled to the JSON text written to src/lib/generated/. */
export function compileJsonl(raw, file = 'content') {
  const records = [];
  raw.split('\n').forEach((line, i) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//')) return; // blank lines + // comments allowed
    try {
      records.push(JSON.parse(trimmed));
    } catch (err) {
      throw new Error(`content: ${file}:${i + 1} invalid JSON -> ${err.message}`);
    }
  });
  return { records, text: `${JSON.stringify(records, null, 2)}\n` };
}

/** The manifest of content domains written beside them. */
export function manifestText(jsonlFiles) {
  return `${JSON.stringify(jsonlFiles.map((f) => f.replace(/\.jsonl$/, '')), null, 2)}\n`;
}
