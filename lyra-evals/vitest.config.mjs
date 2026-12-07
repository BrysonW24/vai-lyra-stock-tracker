// Only the live scorecard. The normal test run does not include *.eval.ts.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.resolve(here, '..'),
  resolve: { alias: { '@': path.resolve(here, '../src') } },
  test: { environment: 'node', include: ['lyra-evals/live.eval.ts'] },
});
