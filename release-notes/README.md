# Release notes

One file per pull request: `release-notes/<your-branch>.json`.

```json
{
  "title": "Move alerts reach 20%",
  "highlights": ["You are now told when a holding moves 20%, as well as 5, 10 and 15."],
  "bump": "minor"
}
```

- Write it for a reader of What's New: no row, train, CI or pull request numbers. Plain hyphens only.
- `bump` is optional: `minor` (default) or `patch`.
- Do not edit `src/lib/version.ts`, `package.json`'s version or `CHANGELOG.md`.
- `npm run release:stamp` numbers the waiting notes before a deploy (one release-files commit to main; `--pr` opens a pull request instead). A Production build refuses to run while one is waiting.
- A branch that already bumped the version: `npm run release:to-note`. Stacked on another branch: add `-- --base origin/<parent-branch>`.
