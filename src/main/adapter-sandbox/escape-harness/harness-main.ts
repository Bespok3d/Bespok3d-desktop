// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The Electron main process of the escape harness. It reads its config from the file named in
// B3D_HARNESS_CONFIG, starts the listeners the probes aim at, runs the scenarios with no visible
// window, writes the report and quits.
import { readFileSync, writeFileSync } from 'fs'

import { app } from 'electron'

import { keepAdapterRendererForeground, registerAdapterScheme } from '../index'
import { NO_RENDERER_BACKGROUNDING } from '../renderer-priority'

import { startEscapeListeners } from './listeners'
import { runScenarios, type HarnessConfig } from './scenarios'

const HARNESS_FAILED_EXIT = 1

function readConfig(): HarnessConfig {
  return JSON.parse(readFileSync(process.env.B3D_HARNESS_CONFIG ?? '', 'utf8')) as HarnessConfig
}

function writeReport(reportPath: string, report: object): void {
  writeFileSync(reportPath, JSON.stringify(report, null, 2))
}

async function runHarness(config: HarnessConfig): Promise<void> {
  await app.whenReady()
  const listeners = await startEscapeListeners()
  const scenarios = await runScenarios({ config, listeners }).finally(() => listeners.close())
  const platform = { os: process.platform, arch: process.arch, electron: process.versions.electron }
  const noSandboxSwitch = app.commandLine.hasSwitch('no-sandbox')
  const rendererBackgroundingOff = app.commandLine.hasSwitch(NO_RENDERER_BACKGROUNDING)
  writeReport(config.reportPath, { platform, mode: config.mode, noSandboxSwitch, rendererBackgroundingOff, userData: app.getPath('userData'), scenarios })
  app.exit(0)
}

function failHarness(config: HarnessConfig, harnessError: unknown): void {
  writeReport(config.reportPath, { fatal: harnessError instanceof Error ? harnessError.stack : String(harnessError) })
  app.exit(HARNESS_FAILED_EXIT)
}

// Electron reads both paths only before ready, and sessionData is set too so no cache lands elsewhere.
function isolateUserData(userDataPath: string): void {
  app.setPath('userData', userDataPath)
  app.setPath('sessionData', userDataPath)
}

function startHarness(): void {
  const config = readConfig()
  isolateUserData(config.userDataPath)
  runHarness(config).catch((harnessError: unknown) => failHarness(config, harnessError))
}

registerAdapterScheme()
keepAdapterRendererForeground()
// No dock icon and no focus steal on macOS: the harness must never show anything.
if (process.platform === 'darwin') app.setActivationPolicy('prohibited')
// A scenario destroys its window; the harness keeps running until every scenario is done.
app.on('window-all-closed', () => undefined)
// Without a readable config there is no report path, so the failure can only go to stderr.
try {
  startHarness()
} catch (configError) {
  process.stderr.write(`The escape harness could not start: ${configError instanceof Error ? configError.message : String(configError)}\n`)
  app.exit(HARNESS_FAILED_EXIT)
}
