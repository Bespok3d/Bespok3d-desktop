// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs the built escape harness in the real Electron binary and returns its report. The harness
// writes the report to a file, so Electron's own console output can never be mistaken for it.
import { execFile } from 'child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'fs'
import { createRequire } from 'module'
import { join } from 'path'
import { promisify } from 'util'

import type { HarnessBundles } from './build-harness'
import { harnessRunLimitMs } from './run-limits'
import type { HarnessConfig, HarnessMode, ScenarioReport } from './scenarios'

export interface HarnessReport {
  platform: { os: string, arch: string, electron: string }
  mode: HarnessMode
  noSandboxSwitch: boolean
  rendererBackgroundingOff: boolean
  userData: string
  scenarios: ScenarioReport[]
}

const runFile = promisify(execFile)
const MS_PER_SECOND = 1000
// Requiring the electron package from Node gives the path of its binary.
const ELECTRON_BINARY = createRequire(import.meta.url)('electron') as string
// The two ways a user can switch the OS sandbox off: a command line switch or an environment variable.
const MODE_SWITCHES: Record<HarnessMode, string[]> = { 'sandboxed': [], 'no-sandbox': ['--no-sandbox'], 'sandbox-env-off': [] }
const MODE_ENVIRONMENT: Record<HarnessMode, NodeJS.ProcessEnv> = {
  'sandboxed': {},
  'no-sandbox': {},
  'sandbox-env-off': { ELECTRON_DISABLE_SANDBOX: '1' },
}

// Inherited variables could turn Electron into plain Node or switch the sandbox off behind the mode's back.
function electronEnvironment(mode: HarnessMode, configPath: string): NodeJS.ProcessEnv {
  const { ELECTRON_RUN_AS_NODE: _runAsNode, ELECTRON_DISABLE_SANDBOX: _disableSandbox, ...inherited } = process.env

  return { ...inherited, ...MODE_ENVIRONMENT[mode], B3D_HARNESS_CONFIG: configPath }
}

// A run that died before writing its report leaves nothing to read; the process error then says why.
function fatalOf(reportPath: string): string | null {
  try {
    const report = JSON.parse(readFileSync(reportPath, 'utf8')) as { fatal?: string }

    return report.fatal ?? null
  } catch {
    return null
  }
}

function processFailure(runError: unknown, runLimitMs: number): string {
  if (runError instanceof Error && runError.name === 'AbortError') return `Electron ran past its ${runLimitMs / MS_PER_SECOND} s run limit and was stopped`

  return runError instanceof Error ? runError.message : String(runError)
}

function harnessFailure(mode: HarnessMode, reportPath: string, runError: unknown, runLimitMs: number): Error {
  const failure = fatalOf(reportPath) ?? processFailure(runError, runLimitMs)

  return new Error(`The escape harness failed in ${mode} mode: ${failure}`, { cause: runError })
}

function readReport(mode: HarnessMode, reportPath: string): HarnessReport {
  if (!existsSync(reportPath)) throw new Error(`The escape harness failed in ${mode} mode: Electron quit without writing its report`)

  return JSON.parse(readFileSync(reportPath, 'utf8')) as HarnessReport
}

// The run is stopped through an abort signal, not execFile's timeout: Electron quits on the timeout's
// SIGTERM with exit code 0, so a stopped run looked like a finished one with no report. SIGKILL,
// because an abort does not wait for the exit and a busy main thread would never act on SIGTERM.
// Each run gets a userData folder of its own: runs sharing Electron's default one share its profile
// lock and caches, so one run could change what the next one finds.
export async function runHarness(bundles: HarnessBundles, workDir: string, mode: HarnessMode, runLimitMs = harnessRunLimitMs(mode)): Promise<HarnessReport> {
  const configPath = join(workDir, `${mode}-config.json`)
  const reportPath = join(workDir, `${mode}-report.json`)
  const userDataPath = mkdtempSync(join(workDir, `${mode}-user-data-`))
  const config: HarnessConfig = { mode, reportPath, userDataPath, ...bundles }
  writeFileSync(configPath, JSON.stringify(config))
  await runFile(ELECTRON_BINARY, [...MODE_SWITCHES[mode], bundles.mainPath], {
    env: electronEnvironment(mode, configPath),
    signal: AbortSignal.timeout(runLimitMs),
    killSignal: 'SIGKILL',
  }).catch((runError: unknown) => { throw harnessFailure(mode, reportPath, runError, runLimitMs) })

  return readReport(mode, reportPath)
}
