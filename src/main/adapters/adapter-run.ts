// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// One job's run of one proved adapter against one printer: the client runs in the sandbox, every
// command it sends goes through the app's own SSH session, and the step context lives here, so a
// patch one step returns (and the address the printer came back on) reaches every later step.
import type { AdapterLogLevel, AdapterStepContext, AdapterStepInfo, AdapterStepPatch } from '@bespok3d/contract/adapter-sdk'
import { openAdapterSandbox } from '../adapter-sandbox'
import type { AdapterSandbox } from '../adapter-sandbox'
import type { DaemonPackageSource } from '../adapter-sandbox/sdk-handlers'
import type { PrinterLogin } from '../printers/ssh-login'
import { connect } from '../ssh'
import type { SshConnectOptions, SshSession } from '../ssh'
import type { OpenedAdapter } from './adapter-package'
import { daemonPackageSource } from './daemon-package-source'
import { keptCopiesRoot, saveKeptCopy } from './kept-copy'
import { REPORT_ONLY_STEP_IDS } from './step-ids'

export type StepProgress = (hint: string, stepFraction?: number) => void

export interface AdapterLogLine {
  level: AdapterLogLevel
  text: string
}

export interface StepOutcome {
  patch: AdapterStepPatch
  ip: string
  logs: AdapterLogLine[]
}

// Who the printer is and what the app already holds for it. Which account the steps run as is the
// adapter's own fact, so the copy that runs fills it in.
export type RunContext = Omit<AdapterStepContext, 'runtimeUser'>

// Who the run is for and how the app logs in. The login never crosses into the sandbox.
export interface AdapterRunTarget {
  ctx: RunContext
  login: PrinterLogin
}

function ignoreProgress(): void {}

export class AdapterRun {
  readonly adapter: OpenedAdapter
  private readonly login: PrinterLogin
  private readonly keptRoot: string
  private readonly daemonPackage: DaemonPackageSource
  private stepContext: AdapterStepContext
  private sandbox: AdapterSandbox | null = null
  private progress: StepProgress = ignoreProgress
  private readonly logLines: AdapterLogLine[] = []
  private keptCopySaved = false

  private constructor(adapter: OpenedAdapter, target: AdapterRunTarget, keptRoot: string) {
    this.adapter = adapter
    this.login = target.login
    this.stepContext = { ...target.ctx, runtimeUser: adapter.metadata.defaults.runtimeUser }
    this.keptRoot = keptRoot
    this.daemonPackage = daemonPackageSource()
  }

  static async open(adapter: OpenedAdapter, target: AdapterRunTarget, keptRoot: string = keptCopiesRoot()): Promise<AdapterRun> {
    const run = new AdapterRun(adapter, target, keptRoot)
    await run.openSandbox()

    return run
  }

  get context(): AdapterStepContext {
    return this.stepContext
  }

  hasStep(stepId: string): boolean {
    return this.liveSandbox().steps.some((step) => step.id === stepId)
  }

  stepInfo(stepId: string): AdapterStepInfo {
    const step = this.adapter.metadata.steps.find((candidate) => candidate.id === stepId)
    if (!step) throw new Error(`The ${this.adapter.id} adapter has no step ${stepId}`)

    return step
  }

  // stepOnly is context for this one step alone, such as sending only the files that changed.
  async runStep(stepId: string, onProgress: StepProgress = ignoreProgress, stepOnly: Partial<AdapterStepContext> = {}): Promise<StepOutcome> {
    const firstLogLine = this.logLines.length
    this.progress = onProgress
    try {
      const result = await this.liveSandbox().runStep(stepId, { ...this.stepContext, ...stepOnly })
      this.stepContext = { ...this.stepContext, ...result.patch, ip: result.ip }
      if (!REPORT_ONLY_STEP_IDS.has(stepId)) this.keepCopyOnce()

      return { ...result, logs: this.logLines.slice(firstLogLine) }
    } catch (stepError) {
      this.followPrinter()
      throw stepError
    } finally {
      this.progress = ignoreProgress
    }
  }

  // A sandbox that lost its link to the printer is finished; a retry needs a fresh one.
  async reopen(): Promise<void> {
    this.close()
    await this.openSandbox()
  }

  // For the little the app does on the printer itself (its access list, the daemon log), on a session
  // of its own so it never interleaves with a step.
  async withAppSession<Result>(work: (session: SshSession) => Promise<Result>): Promise<Result> {
    const session = await connect(this.loginAt(this.stepContext.ip))
    try {
      return await work(session)
    } finally {
      session.close()
    }
  }

  close(): void {
    this.sandbox?.close()
    this.sandbox = null
  }

  private loginAt(ip: string): SshConnectOptions {
    return { ...this.login, host: ip }
  }

  private followPrinter(): void {
    if (!this.sandbox) return
    this.stepContext = { ...this.stepContext, ip: this.sandbox.printerIp() }
  }

  private liveSandbox(): AdapterSandbox {
    if (!this.sandbox) throw new Error(`The ${this.adapter.id} adapter run is closed`)

    return this.sandbox
  }

  // The sandbox takes the session over and closes it on a failed start, except when the printer's
  // identity cannot even be read, so it is closed here too (closing twice is harmless).
  private async openSandbox(): Promise<void> {
    const session = await connect(this.loginAt(this.stepContext.ip))
    try {
      this.sandbox = await openAdapterSandbox({
        clientSource: this.adapter.clientSource,
        session,
        connectPrinter: (ip) => connect(this.loginAt(ip)),
        packageFiles: this.adapter.packageFiles,
        daemonPackage: this.daemonPackage,
        onProgress: (hint, stepFraction) => this.progress(hint, stepFraction),
        onLog: (level, text) => this.logLines.push({ level, text }),
      })
    } catch (startError) {
      session.close()
      throw startError
    }
  }

  // The copy that has changed this printer is the one kept as its way back to stock. Failing to
  // keep it must not fail the user's job: the previous kept copy, or the bundled floor, still stands.
  private keepCopyOnce(): void {
    if (this.keptCopySaved) return
    this.keptCopySaved = true
    try {
      saveKeptCopy(this.keptRoot, this.stepContext.printerId, this.adapter)
    } catch (keepError) {
      console.warn(`[adapters] ${this.adapter.id} ${this.adapter.version} was not kept for ${this.stepContext.printerId}: ${String(keepError)}`)
    }
  }
}
