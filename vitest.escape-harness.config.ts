// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { configDefaults, defineConfig } from 'vitest/config'

import unitTestConfig, { ESCAPE_HARNESS_TESTS } from './vitest.config'

// The harness bundles the sandbox at run time instead of importing it, so `--changed` cannot see that
// a sandbox edit affects it: any change under these paths reruns the whole harness.
const SANDBOX_SOURCES = ['**/src/main/adapter-sandbox/**', '**/src/preload/adapter-sandbox.ts']

// The real-Electron escape harness, on its own so no other test file competes with it for the CPU.
export default defineConfig({
  ...unitTestConfig,
  test: {
    ...unitTestConfig.test,
    include: [ESCAPE_HARNESS_TESTS],
    // The harness reads no other repo, so it never waits on fetching the pinned sources.
    globalSetup: [],
    exclude: configDefaults.exclude,
    forceRerunTriggers: [...configDefaults.forceRerunTriggers, ...SANDBOX_SOURCES],
  },
})
