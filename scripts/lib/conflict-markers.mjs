/**
 * Finds committed merge-conflict markers (row 611: #565 passed every check with them left in SKILL-CHAIN.md).
 *
 * A marker is a line that starts with seven `<` or seven `>` followed by a space or the end of the line, and a line of
 * exactly seven `=` that sits between an opening and a closing marker. A bare `=======` outside a conflict is a
 * Markdown heading underline and is left alone.
 */
const OPEN = /^<{7}(?: |$)/;
const CLOSE = /^>{7}(?: |$)/;
const MIDDLE = /^={7}$/;

/** Returns [{ line, kind }] (1-based line numbers) for every marker in `text`. */
export function findConflictMarkers(text) {
  const found = [];
  let inConflict = false;
  text.split(/\r?\n/).forEach((line, index) => {
    const n = index + 1;
    if (OPEN.test(line)) {
      inConflict = true;
      found.push({ line: n, kind: 'opening' });
    } else if (CLOSE.test(line)) {
      inConflict = false;
      found.push({ line: n, kind: 'closing' });
    } else if (inConflict && MIDDLE.test(line)) {
      found.push({ line: n, kind: 'separator' });
    }
  });
  return found;
}

/** Tracked files that are text, by extension: binary and lock files are left out. */
export function isCheckedPath(file) {
  if (/(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/.test(file)) return false;
  return !/\.(png|jpe?g|gif|webp|ico|icns|pdf|woff2?|ttf|otf|eot|zip|gz|mp3|mp4|mov|wasm|car|xcassets|lockb)$/i.test(file);
}
