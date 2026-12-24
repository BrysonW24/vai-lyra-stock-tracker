import { FlatCompat } from '@eslint/eslintrc';

// ESLint 9 flat config. `next lint` is deprecated (removed in Next 16), so the
// `lint` script runs `eslint .` directly against this file. Rules come from the
// official Next.js presets (core-web-vitals + typescript).
const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

const config = [
  {
    ignores: [
      'node_modules/**',
      '.next*/**', // .next plus isolated build dirs like .next-verify
      '.venv/**',
      'out/**',
      'coverage/**',
      'src/lib/generated/**', // compiled from content/*.jsonl - never hand-edited
      'next-env.d.ts',
      'ios/**', // Capacitor shell: Xcode project + gitignored archive output (Capacitor's own JS bridge is not ours to lint)
      'native/**', // offline fallback shell page

    ],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      // Strict-mode posture: an `any` needs an inline justification, same as @ts-expect-error.
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-expect-error': 'allow-with-description', 'ts-ignore': false },
      ],
      // Unused code is an error here, not a warning - dead imports/locals rot fast.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // 'date-fns' loads 304 files to give one function, again in every test file that reaches it. That was over half
      // of the unit suite's loading time (24 Dec 2026). Its functions each have a file of their own.
      'no-restricted-imports': [
        'error',
        { paths: [{ name: 'date-fns', message: "Import the function's own file, such as 'date-fns/format'. 'date-fns' loads 304 files in every test that reaches it." }] },
      ],
    },
  },
  {
    // CommonJS config/scripts (next.config.js, tooling) legitimately use require().
    files: ['**/*.js', '**/*.cjs'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
];

export default config;
