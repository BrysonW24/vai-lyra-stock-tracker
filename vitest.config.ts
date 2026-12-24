import path from 'path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // JSX transform for component render tests (.tsx, via @testing-library/react). The node .ts tests
  // that make up the bulk of the suite are unaffected - only files containing JSX are transformed.
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // Next enforces this marker in its server/client graph; Vitest runs server route modules in Node.
      'server-only': path.resolve(__dirname, './tests/setup/server-only.ts'),
    },
  },
  test: {
    environment: 'node',
    globals: true,
    // Refuses to start when the environment points at a database that is not on this machine.
    setupFiles: ['./tests/setup/local-database-only.ts', './tests/setup/web-storage.ts'],
    // The content/AI module graph is heavy to cold-import; under parallel workers a test's first
    // await can exceed the 5s default while imports resolve (the tests themselves run in <5s in
    // isolation). Give headroom so import contention does not flake the suite.
    testTimeout: 20000,
    hookTimeout: 20000,
    // lucide-react ships an ES module per icon, about 1,700 files, and every test file that reaches one icon loaded
    // them all again: most of the suite's time went there. This bundles the library into one file, once per run.
    // The tests still get the real icons. React stays outside the bundle (Vitest excludes it), so there is one React.
    deps: { optimizer: { client: { enabled: true, include: ['lucide-react'] }, ssr: { enabled: true, include: ['lucide-react'] } } },
  },
});
