// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { configDefaults, defineConfig } from 'vitest/config'
import { resolve } from 'path'

export const ESCAPE_HARNESS_TESTS = 'src/main/adapter-sandbox/escape-harness/*.test.ts'

export default defineConfig({
  // A test run is keyless by construction, so no test can reach the analytics host even by accident.
  define: { __APP_VERSION__: '"test"', __ANALYTICS_PROJECT_KEY__: '""', __B3D_CHANNEL__: '"live"', __B3D_DEV_SOURCES__: 'true' },
  // Plugin docs are imported as raw strings via import.meta.glob('**/doc/*.md', {query:'?raw'}). Mark
  // .md as an asset so Vite never runs JS import-analysis on it (which crashes the --changed run when
  // a catalog-importing test is in the changed set; the full run already tolerates it).
  assetsInclude: ['**/*.md'],
  resolve: {
    alias: {
      '@plugins': resolve(__dirname, '../plugins'),
      '@bespok3d/contract': resolve(__dirname, '../lib_bespok3d/ts/contract/index.ts'),
      '@bespok3d/adapter-sdk': resolve(__dirname, '../lib_bespok3d/ts/adapter-sdk/index.ts'),
    },
  },
  server: {
    fs: {
      allow: [resolve(__dirname, '..')],
    },
  },
  test: {
    environment: 'node',
    setupFiles: [resolve(__dirname, 'src/renderer/src/test/dom-storage.ts')],
    css: false,
    // Node 25+ defines its own globalThis.localStorage (undefined without --localstorage-file). Vitest
    // only overrides a global the jsdom window shares when it is on its fixed key list, and
    // localStorage is not, so the jsdom tests would see Node's undefined one instead of jsdom's.
    execArgv: ['--no-experimental-webstorage'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', './tools/**/*.test.ts'],
    // The escape harness drives a real Electron with its own time limits. Beside a few hundred test
    // files it starves for CPU and times out, so it runs alone after them (vitest.escape-harness.config.ts).
    exclude: [...configDefaults.exclude, ESCAPE_HARNESS_TESTS],
    coverage: {
      provider: 'v8',
      all: true,
      include: ['src/**/*.{ts,tsx}'],
      // The cage targets behaviour; static and bootstrap code is not meaningful to cover.
      exclude: ['src/**/*.test.{ts,tsx}', 'src/**/*.test.helpers.ts', 'src/**/*.stories.tsx', 'src/renderer/src/test/**', 'src/**/*.d.ts', 'src/renderer/src/main.tsx', 'src/renderer/src/design-system/icons/**'],
      reporter: ['text', 'json-summary', 'html'],
    },
    // @electron-toolkit/utils reads electron's own exports at import time. Left external it loads
    // natively, outside the module graph, where a test's electron mock never reaches it and the
    // import throws before a single test runs.
    server: { deps: { inline: ['@electron-toolkit/utils'] } },
  },
})
