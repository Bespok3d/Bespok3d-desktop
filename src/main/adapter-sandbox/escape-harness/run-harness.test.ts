// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A harness run that passes its limit, or quits with no report, must say so. Electron quits with
// exit code 0 when it is stopped, which once made a stopped run look finished and surface only as a
// bare file-not-found error.
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { runHarness } from './run-harness'
import { ELECTRON_START_AND_QUIT_MS } from './run-limits'

// Electron needs a display on Linux; CI runs it only where xvfb is set up and says so.
const HARNESS_CAN_RUN = process.platform === 'darwin' || process.env.B3D_SANDBOX_HARNESS === '1'
const SHORT_RUN_LIMIT_MS = 2000
const STOPPED_RUN_TEST_LIMIT_MS = 30_000
// A run that quits by itself runs no scenario, so it gets the harness's own budget for starting and
// quitting Electron: a shorter one would stop a slow start on a busy machine and report a timeout
// instead of the missing report this test is about.
const SILENT_QUIT_RUN_LIMIT_MS = ELECTRON_START_AND_QUIT_MS
// The test outlasts the run limit, so a stopped run fails with the harness's own message.
const SILENT_QUIT_TEST_LIMIT_MS = SILENT_QUIT_RUN_LIMIT_MS + STOPPED_RUN_TEST_LIMIT_MS
// An Electron main that never writes a report and never quits; no dock icon on macOS.
const NEVER_ENDING_MAIN = [
  "const { app } = require('electron')",
  "if (process.platform === 'darwin') app.setActivationPolicy('prohibited')",
  'app.whenReady().then(() => setInterval(() => undefined, 1000))',
].join('\n')
// An Electron main that quits at once, as a finished run does, but never writes a report.
const SILENT_QUIT_MAIN = [
  "const { app } = require('electron')",
  "if (process.platform === 'darwin') app.setActivationPolicy('prohibited')",
  'app.whenReady().then(() => app.exit(0))',
].join('\n')
const harness = { workDir: '' }

function createWorkDir(): void {
  harness.workDir = mkdtempSync(join(tmpdir(), 'b3d-run-harness-'))
}

function removeWorkDir(): void {
  if (harness.workDir !== '') rmSync(harness.workDir, { recursive: true, force: true })
}

async function runHarnessMain(mainName: string, mainSource: string, runLimitMs: number): Promise<unknown> {
  const mainPath = join(harness.workDir, mainName)
  writeFileSync(mainPath, mainSource)
  const bundles = { mainPath, preloadPath: '', clientPath: '', newerClientPath: '' }

  return runHarness(bundles, harness.workDir, 'sandboxed', runLimitMs)
}

describe.skipIf(!HARNESS_CAN_RUN)('running the escape harness in real Electron', () => {
  beforeAll(createWorkDir)
  afterAll(removeWorkDir)

  it('fails a run that passes its limit as a timeout, not as a missing report', async () => {
    await expect(runHarnessMain('never-ending-main.cjs', NEVER_ENDING_MAIN, SHORT_RUN_LIMIT_MS))
      .rejects.toThrow('The escape harness failed in sandboxed mode: Electron ran past its 2 s run limit and was stopped')
  }, STOPPED_RUN_TEST_LIMIT_MS)

  it('fails a run that quits without a report by saying so, not with a bare file-not-found', async () => {
    await expect(runHarnessMain('silent-quit-main.cjs', SILENT_QUIT_MAIN, SILENT_QUIT_RUN_LIMIT_MS))
      .rejects.toThrow('The escape harness failed in sandboxed mode: Electron quit without writing its report')
  }, SILENT_QUIT_TEST_LIMIT_MS)
})
