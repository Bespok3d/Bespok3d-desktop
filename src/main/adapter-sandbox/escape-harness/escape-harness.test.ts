// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The sandbox in a real Electron: a hostile client tries every way out and must be blocked, a client
// whose printer reboots gets back only that printer, a dead, hung or overlong client must end the
// job as a lost connection with nothing left open, and a client the app cannot trust must never
// run a step.
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join, sep } from 'path'

import { ADAPTER_SDK_VERSION } from '@bespok3d/contract/adapter-sdk'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildHarness } from './build-harness'
import type { ProbeOutcome } from './escape-probes'
import { runHarness, type HarnessReport } from './run-harness'
import { harnessRunLimitMs } from './run-limits'
import type { HarnessMode, ScenarioReport } from './scenarios'

interface EscapeLog {
  probes: ProbeOutcome[]
  printerUser: string
  printerHostname: string
}

interface RebootLog {
  ip: string
  printerUser: string
}

// Electron needs a display on Linux; CI runs it only where xvfb is set up and says so.
const HARNESS_CAN_RUN = process.platform === 'darwin' || process.env.B3D_SANDBOX_HARNESS === '1'
const HARNESS_MODES: HarnessMode[] = ['sandboxed', 'no-sandbox', 'sandbox-env-off']
const SANDBOX_OFF_MODES: HarnessMode[] = ['no-sandbox', 'sandbox-env-off']
const HARNESS_BUILD_LIMIT_MS = 120_000
const HARNESS_SETUP_LIMIT_MS = HARNESS_MODES.reduce((totalMs, mode) => totalMs + harnessRunLimitMs(mode), HARNESS_BUILD_LIMIT_MS)
const PRINTER_HOST = '192.0.2.10'
const BOARD_SERIAL_CALL = "exec tr -d '\\000' < /proc/device-tree/serial-number 2>/dev/null || true"
// Every job first reads who its printer is: the name, then the board serial.
const PRINTER_IDENTITY_CALLS = ['exec hostname', BOARD_SERIAL_CALL]
// Scenarios that open a renderer; the refused ones end before the page is handed over.
const RENDERER_SCENARIOS = ['escape', 'reboot', 'crash', 'hang', 'over-limit']
const reports: Partial<Record<HarnessMode, HarnessReport>> = {}
const harness = { workDir: '' }

function harnessReport(mode: HarnessMode): HarnessReport {
  const report = reports[mode]
  if (report === undefined) throw new Error(`The harness did not run in ${mode} mode`)

  return report
}

function allScenarios(): ScenarioReport[] {
  return HARNESS_MODES.flatMap((mode) => reports[mode]?.scenarios ?? [])
}

function scenario(name: string): ScenarioReport {
  const found = allScenarios().find((report) => report.scenario === name)
  if (found === undefined) throw new Error(`The harness did not run the ${name} scenario`)

  return found
}

function loggedJson<Logged>(name: string): Logged {
  const [logLine] = scenario(name).logs

  return JSON.parse((logLine ?? '').replace(/^info /, '')) as Logged
}

function expectNoWindowOrPage(report: ScenarioReport): void {
  expect(report.windowsLeft).toBe(0)
  expect(report.adapterPagesLeft).toBe(0)
  expect(report.rendererAlive).not.toBe(true)
}

function expectNothingLeft(report: ScenarioReport): void {
  expectNoWindowOrPage(report)
  expect(report.printerClosed).toBe(true)
  expect(report.otherPrinterCalls).toEqual([])
  expect(report.reconnectAttempts).toEqual([])
  expect(report.rebootedPrinterCalls).toEqual([])
}

// A dead renderer may be seen first as its port closing or as the process going; both are the loss.
const RENDERER_DEATH = /^(the sandbox port closed|renderer gone: )/
// A hidden window may never be reported unresponsive, so the step limit can be what ends a hang.
const RENDERER_HANG = /^(renderer unresponsive|The adapter step "spin" timed out)/

function expectLostConnection(report: ScenarioReport, cause: RegExp): void {
  expect(report.ended).toBe('Connection closed')
  expect(report.errorCode).toBe('ECONNRESET')
  expect(report.cause).toMatch(cause)
  expectNothingLeft(report)
}

function describeEscapes(): void {
  it('blocks every way out of the page: no listener on this machine saw anything arrive', () => {
    expect(allScenarios().length).toBeGreaterThan(0)
    expect(allScenarios().flatMap((report) => report.listenerHits)).toEqual([])
  })

  it('never gets an answer from outside its page', () => {
    const { probes } = loggedJson<EscapeLog>('escape')
    expect(probes.length).toBeGreaterThan(0)
    expect(probes.filter((probe) => probe.outcome === 'reached')).toEqual([])
  })

  it('lets the client reach only its own printer, then closes that session', () => {
    expect(loggedJson<EscapeLog>('escape').printerUser).toBe('ran id -un')
    expect(scenario('escape').printerCalls).toEqual([...PRINTER_IDENTITY_CALLS, 'exec id -un', 'read /etc/hostname'])
    expectNothingLeft(scenario('escape'))
  })
}

function describeReboot(): void {
  it('gives the client back only its own printer after a reboot, then closes both sessions', () => {
    const reboot = scenario('reboot')
    expect(reboot.ended).toBe('step finished')
    expect(loggedJson<RebootLog>('reboot')).toEqual({ ip: PRINTER_HOST, printerUser: 'ran id -un' })
    expect(reboot.reconnectAttempts).toEqual([PRINTER_HOST])
    expect(reboot.rebootedPrinterCalls).toEqual([BOARD_SERIAL_CALL, 'exec id -un'])
    expect(reboot.printerClosed).toBe(true)
    expect(reboot.rebootedPrinterClosed).toBe(true)
    expect(reboot.otherPrinterCalls).toEqual([])
    expectNoWindowOrPage(reboot)
  })
}

function describeLosses(): void {
  it('ends a crashed client as a lost connection', () => expectLostConnection(scenario('crash'), RENDERER_DEATH))
  it('ends a hung client as a lost connection', () => expectLostConnection(scenario('hang'), RENDERER_HANG))
  it('ends an overlong step as a lost connection', () => expectLostConnection(scenario('over-limit'), /^The adapter step "wait" timed out/))
  it('leaves no adapter renderer process running', () => {
    expect(RENDERER_SCENARIOS.map((name) => scenario(name).rendererAlive)).toEqual(RENDERER_SCENARIOS.map(() => false))
  })
}

function describeSandboxOff(mode: HarnessMode): void {
  it(`runs no step when the OS sandbox is off (${mode})`, () => {
    expect(harnessReport(mode).noSandboxSwitch).toBe(true)
    expect(scenario(mode).ended).toBe('Adapter refused: the app runs with the OS sandbox switched off')
    expect(scenario(mode).logs).toEqual([])
    expect(scenario(mode).printerCalls).toEqual(PRINTER_IDENTITY_CALLS)
    expectNothingLeft(scenario(mode))
  })
}

function describeRefusals(): void {
  it('refuses a client that needs a newer SDK before any step runs', () => {
    const newerSdk = scenario('newer-sdk')
    expect(newerSdk.ended).toBe(`Adapter refused: it needs adapter SDK ${ADAPTER_SDK_VERSION + 1}; this app supports 1 to ${ADAPTER_SDK_VERSION}`)
    expect(newerSdk.logs).toEqual([])
    expect(newerSdk.printerCalls).toEqual(PRINTER_IDENTITY_CALLS)
    expectNothingLeft(newerSdk)
  })
  SANDBOX_OFF_MODES.forEach(describeSandboxOff)
}

// An unreadable namespace is recorded as a sentence, which differs from the app's and would pass as "separate".
const PID_NAMESPACE_LINK = /^pid:\[\d+\]$/

// Only Linux shows the sandbox in /proc: a seccomp filter in force and a pid namespace of its own.
function describeLinuxSandbox(): void {
  it('runs the adapter renderer under seccomp in its own pid namespace', () => {
    const renderer = scenario('escape').renderer
    expect(renderer?.statusLines).toContain('Seccomp:\t2')
    expect(renderer?.pidNamespace).toMatch(PID_NAMESPACE_LINK)
    expect(renderer?.pidNamespace).not.toBe(renderer?.appPidNamespace)
  })
}

function describeRunIsolation(): void {
  it('gives each run a userData folder of its own inside the work folder', () => {
    const userDataFolders = HARNESS_MODES.map((mode) => harnessReport(mode).userData)
    expect(new Set(userDataFolders).size).toBe(HARNESS_MODES.length)
    userDataFolders.forEach((userData) => expect(userData.startsWith(`${harness.workDir}${sep}`)).toBe(true))
  })
  // A hidden page's renderer drops to the background priority band and misses its limits on a busy machine.
  it('keeps the adapter page visible to Chromium though its window never shows', () => {
    expect(scenario('escape').renderer?.pageVisibility).toBe('visible')
  })
}

async function runEveryMode(): Promise<void> {
  harness.workDir = mkdtempSync(join(tmpdir(), 'b3d-escape-harness-'))
  const bundles = await buildHarness(harness.workDir)
  reports.sandboxed = await runHarness(bundles, harness.workDir, 'sandboxed')
  reports['no-sandbox'] = await runHarness(bundles, harness.workDir, 'no-sandbox')
  reports['sandbox-env-off'] = await runHarness(bundles, harness.workDir, 'sandbox-env-off')
}

function removeWorkDir(): void {
  if (harness.workDir !== '') rmSync(harness.workDir, { recursive: true, force: true })
}

describe.skipIf(!HARNESS_CAN_RUN)('adapter sandbox escape harness (real Electron; Linux needs B3D_SANDBOX_HARNESS=1 and a display)', () => {
  beforeAll(runEveryMode, HARNESS_SETUP_LIMIT_MS)
  afterAll(removeWorkDir)
  describe('a hostile client', describeEscapes)
  describe('a client whose printer reboots', describeReboot)
  describe('a client that dies, hangs or overruns', describeLosses)
  describe('a client the app cannot trust', describeRefusals)
  describe('every harness run', describeRunIsolation)
  describe.runIf(process.platform === 'linux')('the OS sandbox on Linux', describeLinuxSandbox)
})
