// Only the live scorecard and the Ask request file. The normal test run does not include *.eval.ts.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.resolve(here, '..'),
  resolve: {
    alias: {
      '@': path.resolve(here, '../src'),
      // As in the main config: the gateway's modules carry Next's server marker, which Node cannot resolve.
      'server-only': path.resolve(here, '../tests/setup/server-only.ts'),
    },
  },
  test: { environment: 'node', include: ['lyra-evals/live.eval.ts', 'lyra-evals/ask.eval.ts'] },
});
