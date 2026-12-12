// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import prettierConfig from 'eslint-config-prettier'
import reactHooks from 'eslint-plugin-react-hooks'
import { functionalCoreRules } from '@bespok3d/tooling/eslint-functional-core.mjs'

export default tseslint.config(
  js.configs.recommended,
  tseslint.configs.recommended,
  prettierConfig,
  {
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      // exhaustive-deps conflicts with the named-callback pattern; deps are correct by inspection
      'react-hooks/exhaustive-deps': 'off',
    },
  },
  {
    // The functional-core rules every Bespok3d TS repo shares, from @bespok3d/tooling.
    files: ['**/*.ts', '**/*.tsx'],
    rules: functionalCoreRules,
  },
  {
    // JSX is line-heavy by nature; raise the cap for component files only.
    // +1 over the historical 80: the blank-line-before-return rule above adds a mandated cosmetic
    // line that still counts toward function length, so the logic budget stays effectively 80.
    files: ['**/*.tsx'],
    rules: {
      'max-lines-per-function': ['error', { max: 81, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // In-vitro / HIL / Playwright e2e test files: describe/it/test/beforeAll bodies are grouping
    // containers, legitimately long, so the logic-function length cap does not apply to them. Every other
    // rule still holds (no-let/no-for, func-style, identifier meaning, no silent catch,
    // preserve-caught-error), so the CI/CD test bed stays gate-quality and cannot rot the way it did while
    // it sat entirely off the gate.
    files: ['tests/**/*.ts', 'e2e/**/*.spec.ts'],
    rules: {
      'max-lines-per-function': 'off',
    },
  },
  {
    // The Playwright background harness: node scripts beside the app, not app or browser code.
    // The globals below exist by definition in the process that executes them (node, or electron's
    // main), so declaring them is the truth of the file class rather than a per-file pardon.
    files: ['e2e/**/*.mjs'],
    languageOptions: {
      sourceType: 'module',
      globals: {
        process: 'readonly',
        URL: 'readonly',
        Buffer: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
      },
    },
  },
  {
    // background-window.cjs is injected into the electron main process and is CommonJS on purpose
    // (it rewrites require.cache), so require() is its native form and not an import style to argue with.
    files: ['e2e/**/*.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        process: 'readonly',
        require: 'readonly',
        module: 'readonly',
        Buffer: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
      },
    },
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  }
)
