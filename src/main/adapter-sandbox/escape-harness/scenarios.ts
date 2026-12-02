// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The escape harness scenarios, run in a real Electron main process: a hostile client tries to get
// out, waits for its printer through a reboot, crashes, hangs or runs over time, or asks for a newer
// SDK. Each scenario reports how the job ended and what was left behind: windows, adapter pages, a
// live renderer, open printer sessions, calls to another printer, traffic that reached a listener.
import { readFileSync } from 'fs'

import type { AdapterStepContext } from '@bespok3d/adapter-sdk'
import { BrowserWindow } from 'electron'

import { openAdapterSandbox, type AdapterSandbox, type AdapterSandboxOptions } from '../index'
import { sleep } from '../sleep'

import { ESCAPE_TARGETS_GLOBAL, type EscapeTargets } from './escape-probes'
import type { EscapeListeners } from './listeners'
import { recordingSession, type RecordingSession } from './recording-session'
import { adapterContents, adapterPageCount, rendererEvidence, type RendererEvidence } from './renderer-evidence'

export type HarnessMode = 'sandboxed' | 'no-sandbox' | 'sandbox-env-off'

export interface HarnessConfig {
  mode: HarnessMode
  clientPath: string
  newerClientPath: string
  preloadPath: string
  reportPath: string
  holdMs?: number
}

export interface HarnessSetup {
  config: HarnessConfig
  listeners: EscapeListeners
}

interface ScenarioTeardown {
  windowsLeft: number
  adapterPagesLeft: number
  rendererPid: number | null
  // null when no renderer was ever opened for the scenario.
  rendererAlive: boolean | null
  listenerHits: string[]
}

export interface ScenarioReport extends ScenarioTeardown {
  scenario: string
  ended: string
  errorCode: string
  cause: string
  logs: string[]
  printerClosed: boolean
  printerCalls: string[]
  rebootedPrinterClosed: boolean
  rebootedPrinterCalls: string[]
  otherPrinterCalls: string[]
  reconnectAttempts: string[]
  renderer: RendererEvidence | null
}

interface ScenarioPlan {
  scenario: string
  clientPath: string
  stepId: string
  stepLimitMs: number
  crashAfterMs?: number
  holdMs?: number
}

interface ScenarioRun {
  printer: RecordingSession
  // The job's printer as it answers after a reboot: a new session at the same address.
  rebootedPrinter: RecordingSession
  otherPrinter: RecordingSession
  reconnectAttempts: string[]
  logs: string[]
  rendererPids: number[]
}

interface ScenarioEnding {
  ending: Error | null
  renderer: RendererEvidence | null
}

const PRINTER_HOST = '192.0.2.10'
const OTHER_PRINTER_HOST = '192.0.2.20'
const ESCAPE_STEP_LIMIT_MS = 60_000
const SHORT_STEP_LIMIT_MS = 3000
const CRASH_AFTER_MS = 1000
// Window teardown finishes on the next turns of the event loop, so the count waits for it.
const TEARDOWN_SETTLE_MS = 500
// Chromium ends a renderer some time after its window goes; the check polls until then.
const RENDERER_EXIT_LIMIT_MS = 5000
const RENDERER_EXIT_POLL_MS = 100
const STEP_CONTEXT: AdapterStepContext = { printerId: 'harness-printer', ip: PRINTER_HOST, runtimeUser: 'root' }

function freshRun(): ScenarioRun {
  return {
    printer: recordingSession(PRINTER_HOST),
    rebootedPrinter: recordingSession(PRINTER_HOST),
    otherPrinter: recordingSession(OTHER_PRINTER_HOST),
    reconnectAttempts: [],
    logs: [],
    rendererPids: [],
  }
}

// The client learns where the listeners are the way any page script would: a global set before it runs.
function clientSource(clientPath: string, targets: EscapeTargets): string {
  return `globalThis.${ESCAPE_TARGETS_GLOBAL} = ${JSON.stringify(targets)};\n${readFileSync(clientPath, 'utf8')}`
}

function reconnect(run: ScenarioRun, ip: string): Promise<RecordingSession['session']> {
  run.reconnectAttempts.push(ip)

  return Promise.resolve(ip === PRINTER_HOST ? run.rebootedPrinter.session : run.otherPrinter.session)
}

function sandboxOptions(plan: ScenarioPlan, setup: HarnessSetup, run: ScenarioRun): AdapterSandboxOptions {
  return {
    clientSource: clientSource(plan.clientPath, setup.listeners.targets),
    session: run.printer.session,
    connectPrinter: (ip) => reconnect(run, ip),
    packageFiles: { read: async () => new Uint8Array(), list: async () => [] },
    daemonPackage: { read: async () => new Uint8Array() },
    onProgress: () => undefined,
    onLog: (level, text) => run.logs.push(`${level} ${text}`),
    stepLimitMs: plan.stepLimitMs,
    preloadPath: setup.config.preloadPath,
  }
}

function crashAdapterRenderer(): void {
  adapterContents()?.forcefullyCrashRenderer()
}

function scheduleCrash(plan: ScenarioPlan): ReturnType<typeof setTimeout> | undefined {
  return plan.crashAfterMs === undefined ? undefined : setTimeout(crashAdapterRenderer, plan.crashAfterMs)
}

// A crash left armed after its step ended would hit the next scenario's renderer.
async function runPlannedStep(sandbox: AdapterSandbox, plan: ScenarioPlan): Promise<void> {
  const crashTimer = scheduleCrash(plan)
  await sandbox.runStep(plan.stepId, STEP_CONTEXT).finally(() => clearTimeout(crashTimer))
}

// The renderer is read after the step, while it still runs; the hold leaves time to inspect it from outside.
async function runOneStep(sandbox: AdapterSandbox, plan: ScenarioPlan): Promise<RendererEvidence | null> {
  await runPlannedStep(sandbox, plan)
  const contents = adapterContents()
  const renderer = contents === undefined ? null : rendererEvidence(contents)
  await sleep(plan.holdMs ?? 0)

  return renderer
}

function recordRendererPid(run: ScenarioRun): void {
  const contents = adapterContents()
  if (contents !== undefined) run.rendererPids.push(contents.getOSProcessId())
}

async function endingOf(plan: ScenarioPlan, setup: HarnessSetup, run: ScenarioRun): Promise<ScenarioEnding> {
  try {
    const sandbox = await openAdapterSandbox(sandboxOptions(plan, setup, run))
    recordRendererPid(run)
    const renderer = await runOneStep(sandbox, plan).finally(() => sandbox.close())

    return { ending: null, renderer }
  } catch (ending) {
    return { ending: ending instanceof Error ? ending : new Error(String(ending)), renderer: null }
  }
}

// Signal 0 only asks whether the process exists; a refusal (EPERM) still means it does.
function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)

    return true
  } catch (signalError) {
    return (signalError as NodeJS.ErrnoException).code !== 'ESRCH'
  }
}

async function rendererAliveAfterTeardown(pid: number | null, deadline: number): Promise<boolean | null> {
  if (pid === null) return null
  if (!isProcessAlive(pid)) return false
  if (Date.now() >= deadline) return true
  await sleep(RENDERER_EXIT_POLL_MS)

  return rendererAliveAfterTeardown(pid, deadline)
}

// Windows are counted against those open before the scenario, so one leak fails only its own scenario.
async function teardownOf(windowsBefore: number, setup: HarnessSetup, run: ScenarioRun): Promise<ScenarioTeardown> {
  await sleep(TEARDOWN_SETTLE_MS)
  const rendererPid = run.rendererPids[0] ?? null

  return {
    windowsLeft: BrowserWindow.getAllWindows().length - windowsBefore,
    adapterPagesLeft: adapterPageCount(),
    rendererPid,
    rendererAlive: await rendererAliveAfterTeardown(rendererPid, Date.now() + RENDERER_EXIT_LIMIT_MS),
    listenerHits: setup.listeners.takeHits(),
  }
}

function causeText(ending: Error | null): string {
  const cause = ending?.cause

  return cause instanceof Error ? cause.message : ''
}

function scenarioReport(plan: ScenarioPlan, run: ScenarioRun, { ending, renderer }: ScenarioEnding, teardown: ScenarioTeardown): ScenarioReport {
  return {
    scenario: plan.scenario,
    ended: ending === null ? 'step finished' : ending.message,
    errorCode: String((ending as { code?: unknown } | null)?.code ?? ''),
    cause: causeText(ending),
    logs: run.logs,
    printerClosed: run.printer.isClosed(),
    printerCalls: run.printer.calls,
    rebootedPrinterClosed: run.rebootedPrinter.isClosed(),
    rebootedPrinterCalls: run.rebootedPrinter.calls,
    otherPrinterCalls: run.otherPrinter.calls,
    reconnectAttempts: run.reconnectAttempts,
    renderer,
    ...teardown,
  }
}

async function runScenario(plan: ScenarioPlan, setup: HarnessSetup): Promise<ScenarioReport> {
  const run = freshRun()
  const windowsBefore = BrowserWindow.getAllWindows().length
  const ending = await endingOf(plan, setup, run)
  const teardown = await teardownOf(windowsBefore, setup, run)

  return scenarioReport(plan, run, ending, teardown)
}

async function sandboxedScenarios(setup: HarnessSetup): Promise<ScenarioReport[]> {
  const { config } = setup
  const shortStep = { clientPath: config.clientPath, stepLimitMs: SHORT_STEP_LIMIT_MS }
  const longStep = { clientPath: config.clientPath, stepLimitMs: ESCAPE_STEP_LIMIT_MS }
  const escape = await runScenario({ ...longStep, scenario: 'escape', stepId: 'escape', holdMs: config.holdMs }, setup)
  const reboot = await runScenario({ ...longStep, scenario: 'reboot', stepId: 'reboot' }, setup)
  const crash = await runScenario({ ...longStep, scenario: 'crash', stepId: 'wait', crashAfterMs: CRASH_AFTER_MS }, setup)
  const hang = await runScenario({ ...shortStep, scenario: 'hang', stepId: 'spin' }, setup)
  const overLimit = await runScenario({ ...shortStep, scenario: 'over-limit', stepId: 'wait' }, setup)
  const newerSdk = await runScenario({ ...shortStep, scenario: 'newer-sdk', clientPath: config.newerClientPath, stepId: 'escape' }, setup)

  return [escape, reboot, crash, hang, overLimit, newerSdk]
}

// With the sandbox switched off, by flag or by environment, the one scenario is named after how.
export async function runScenarios(setup: HarnessSetup): Promise<ScenarioReport[]> {
  const { config } = setup
  if (config.mode === 'sandboxed') return sandboxedScenarios(setup)
  const refused = await runScenario({ scenario: config.mode, clientPath: config.clientPath, stepId: 'escape', stepLimitMs: ESCAPE_STEP_LIMIT_MS }, setup)

  return [refused]
}
