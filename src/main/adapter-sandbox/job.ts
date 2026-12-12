// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// One adapter client run, seen from the app. It fails closed: no step runs until the preload has
// reported a sandboxed renderer, the app itself runs with the OS sandbox on, and the client has
// declared an SDK version this app knows. Every message from the client is untrusted; anything
// out of protocol ends the job.
import {
  ADAPTER_SDK_VERSION,
  isAdapterSdkSupported,
  parseSandboxMessage,
  parseStepPatch,
  pickStepContext,
  type AdapterStepContext,
  type AdapterStepInfo,
  type AdapterStepPatch,
  type CallMessage,
  type CallResultMessage,
  type HostMessage,
  type SandboxMessage,
  type StepDoneMessage,
  type StepFailedMessage,
} from '@bespok3d/contract/adapter-sdk'

import { lostConnectionError, sandboxRefusal } from './lost-connection'
import { CLIENT_TEXT_LIMIT, handleSdkCall, type SdkHost } from './sdk-handlers'
import { SDK_CALL_LIMIT_MS, timeoutError, withTimeout } from './timeouts'

export interface SandboxConnection {
  onMessage: (listener: (data: unknown) => void) => void
  onClose: (listener: () => void) => void
  post: (message: HostMessage) => void
  close: () => void
}

export interface AdapterJobOptions {
  connection: SandboxConnection
  host: SdkHost
  // False when the app was started with the OS sandbox switched off, which the renderer cannot see.
  osSandboxOn: boolean
  stepLimitMs: number
  handshakeLimitMs: number
  teardown: () => void
}

type JobPhase = 'awaiting-report' | 'awaiting-hello' | 'ready' | 'closed'

interface RunningStep {
  runId: number
  stepId: string
  timer: ReturnType<typeof setTimeout>
  resolve: (patch: AdapterStepPatch) => void
  reject: (error: Error) => void
}

const VERSION_TEXT_LIMIT = 20

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function callFailure(callId: number, text: string): CallResultMessage {
  return { kind: 'call-result', callId, ok: false, error: text }
}

function describeVersion(declaredVersion: unknown): string {
  return String(declaredVersion).slice(0, VERSION_TEXT_LIMIT)
}

export class AdapterJob {
  readonly ready: Promise<AdapterStepInfo[]>
  private phase: JobPhase = 'awaiting-report'
  private steps: AdapterStepInfo[] = []
  private running: RunningStep | null = null
  private nextRunId = 1
  private callsInFlight = 0
  private failure: Error | null = null
  private readonly options: AdapterJobOptions
  private readonly handshakeTimer: ReturnType<typeof setTimeout>
  private resolveReady: (steps: AdapterStepInfo[]) => void = () => undefined
  private rejectReady: (error: Error) => void = () => undefined

  constructor(options: AdapterJobOptions) {
    this.options = options
    this.ready = new Promise((resolve, reject) => {
      this.resolveReady = resolve
      this.rejectReady = reject
    })
    const handshakeExpired = timeoutError('The adapter handshake', options.handshakeLimitMs)
    this.handshakeTimer = setTimeout(() => this.fail(lostConnectionError(handshakeExpired)), options.handshakeLimitMs)
    options.connection.onMessage((data) => this.receive(data))
    options.connection.onClose(() => this.lose('the sandbox port closed'))
  }

  runStep(stepId: string, ctx: AdapterStepContext): Promise<AdapterStepPatch> {
    if (this.failure !== null) return Promise.reject(this.failure)
    if (this.phase !== 'ready') return Promise.reject(new Error('The adapter job is not running'))
    if (this.running !== null) return Promise.reject(new Error('An adapter step is already running'))
    if (!this.steps.some((step) => step.id === stepId)) return Promise.reject(sandboxRefusal(`it has no step "${stepId}"`))

    return new Promise((resolve, reject) => this.startStep(stepId, ctx, resolve, reject))
  }

  lose(reason: string): void {
    this.fail(lostConnectionError(new Error(reason)))
  }

  close(): void {
    this.shutDown(new Error('The adapter job was closed'))
  }

  private startStep(
    stepId: string,
    ctx: AdapterStepContext,
    resolve: RunningStep['resolve'],
    reject: RunningStep['reject'],
  ): void {
    const runId = this.nextRunId
    const limitMs = this.options.stepLimitMs
    const overLimit = timeoutError(`The adapter step "${stepId}"`, limitMs)
    const timer = setTimeout(() => this.fail(lostConnectionError(overLimit)), limitMs)
    this.nextRunId = runId + 1
    this.running = { runId, stepId, timer, resolve, reject }
    this.post({ kind: 'run-step', runId, stepId, ctx: pickStepContext(ctx) })
  }

  private receive(data: unknown): void {
    if (this.phase === 'closed') return
    const message = parseSandboxMessage(data)
    if (message === null) return this.fail(sandboxRefusal('it sent a malformed message'))
    if (this.phase === 'awaiting-report') return this.acceptReport(message)
    if (this.phase === 'awaiting-hello') return this.acceptHello(message)
    this.acceptWhileReady(message)
  }

  private acceptReport(message: SandboxMessage): void {
    if (message.kind !== 'sandbox-report' || !message.sandboxed) {
      return this.fail(sandboxRefusal('its renderer is not sandboxed'))
    }
    if (!this.options.osSandboxOn) return this.fail(sandboxRefusal('the app runs with the OS sandbox switched off'))
    this.phase = 'awaiting-hello'
  }

  private acceptHello(message: SandboxMessage): void {
    if (message.kind !== 'hello') return this.fail(sandboxRefusal('it did not declare its SDK version and steps'))
    if (!isAdapterSdkSupported(message.sdkVersion)) {
      const declared = describeVersion(message.sdkVersion)

      return this.fail(sandboxRefusal(`it needs adapter SDK ${declared}; this app supports 1 to ${ADAPTER_SDK_VERSION}`))
    }
    clearTimeout(this.handshakeTimer)
    this.steps = message.steps
    this.phase = 'ready'
    this.resolveReady(message.steps)
  }

  private acceptWhileReady(message: SandboxMessage): void {
    if (message.kind === 'call') return this.answerCall(message)
    if (message.kind === 'step-done' || message.kind === 'step-failed') return this.endStep(message)
    this.fail(sandboxRefusal('it repeated its handshake'))
  }

  private answerCall(call: CallMessage): void {
    if (this.running === null) return this.post(callFailure(call.callId, 'No adapter step is running'))
    const work = handleSdkCall(this.options.host, call.method, call.args)
    this.callsInFlight += 1
    void withTimeout(work, SDK_CALL_LIMIT_MS[call.method], call.method)
      .then(
        (value) => this.post({ kind: 'call-result', callId: call.callId, ok: true, value }),
        (error: unknown) => this.post(callFailure(call.callId, errorText(error))),
      )
      .finally(() => { this.callsInFlight -= 1 })
  }

  private endStep(message: StepDoneMessage | StepFailedMessage): void {
    const running = this.running
    if (running === null || running.runId !== message.runId) {
      return this.fail(sandboxRefusal('it ended a step that was not running'))
    }
    // A call still running past its step would act on the printer during the next one.
    if (this.callsInFlight > 0) return this.fail(sandboxRefusal('it ended a step while its SDK calls were still running'))
    this.running = null
    clearTimeout(running.timer)
    if (message.kind === 'step-failed') return running.reject(new Error(message.error.slice(0, CLIENT_TEXT_LIMIT)))
    const patch = parseStepPatch(message.patch)
    if (patch === null) return running.reject(new Error(`The adapter step "${running.stepId}" returned a bad patch`))
    running.resolve(patch)
  }

  private post(message: HostMessage): void {
    if (this.phase === 'closed') return
    this.options.connection.post(message)
  }

  private fail(error: Error): void {
    if (this.phase === 'closed') return
    this.failure = error
    this.shutDown(error)
  }

  private shutDown(reason: Error): void {
    if (this.phase === 'closed') return
    this.phase = 'closed'
    clearTimeout(this.handshakeTimer)
    this.rejectReady(reason)
    this.rejectRunning(reason)
    this.options.teardown()
    this.options.connection.close()
  }

  private rejectRunning(reason: Error): void {
    const running = this.running
    if (running === null) return
    this.running = null
    clearTimeout(running.timer)
    running.reject(reason)
  }
}
