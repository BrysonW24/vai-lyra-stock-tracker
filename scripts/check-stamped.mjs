#!/usr/bin/env node
/**
 * Runs before every build. A Production build with a release note still waiting would serve new
 * code under the old version number, and /api/health and the deploy check would both pass. So it
 * stops here until `npm run release:stamp` has numbered the notes. Previews, local builds and
 * self-hosted builds are not affected.
 */
import { existsSync, readdirSync } from 'node:fs';
import { isNotePath, NOTES_DIR } from './lib/release-notes.mjs';

const waiting = existsSync(NOTES_DIR)
  ? readdirSync(NOTES_DIR).map((name) => `${NOTES_DIR}/${name}`).filter(isNotePath)
  : [];

if (process.env.VERCEL_ENV === 'production' && waiting.length > 0) {
  console.error(`[check-stamped] ${waiting.length} release note(s) not yet stamped: ${waiting.join(', ')}`);
  console.error('[check-stamped] Run `npm run release:stamp`, merge the pull request it opens, then deploy.');
  process.exit(1);
}
