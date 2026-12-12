// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Stand-ins for the adapter sandbox and the app's SSH sessions, for tests of code that runs adapter
// steps. The real sandbox needs an Electron window; these record what the app asked of each, so a test
// reads back which steps ran, with which context, from which copy, on which session.
//   vi.mock('../adapter-sandbox', () => import('../adapters/adapter-run.test.helpers'))
//   vi.mock('../ssh', () => import('../adapters/adapter-run.test.helpers'))
import type { AdapterStepContext, AdapterStepInfo, AdapterStepPatch } from '@bespok3d/contract/adapter-sdk'
import type { AdapterSandbox, AdapterSandboxOptions } from '../adapter-sandbox'
import type { SshConnectOptions, SshSession } from '../ssh'
import type { OpenedAdapter } from './adapter-package'
import { adapterDescriptionKey, openedAdapterFixture } from './adapter-package.test.helpers'

export { shellQuote } from '../ssh-shell-quote'

// A client whose source carries this mark does not start, the way a broken release would not.
export const BROKEN_CLIENT_MARK = '// broken client'

export interface FakeSandbox {
  options: AdapterSandboxOptions
  // A step that sets this stands for a printer that came back on another address.
  printerIp: string
  stepsRun: Array<{ stepId: string; ctx: AdapterStepContext }>
  closed: boolean
}

export interface FakeStepAnswer {
  patch?: AdapterStepPatch
  ip?: string
}

export type FakeStepBehaviour = (sandbox: FakeSandbox, ctx: AdapterStepContext) => Promise<FakeStepAnswer | void>

export interface FakeSession extends SshSession {
  options: SshConnectOptions
  commands: string[]
  closed: boolean
}

export const fakeSandboxes: FakeSandbox[] = []
export const fakeSessions: FakeSession[] = []
export const fakeStepBehaviours = new Map<string, FakeStepBehaviour>()
export const fakeCommandAnswers = new Map<string, string>()
// A command listed here throws instead of answering, the way a printer drops the line mid-command.
export const fakeCommandFailures = new Map<string, Error>()
export const fakeServedStepIds: string[] = []
// Each connect takes the next refusal off this list and throws it, the way a printer that does not
// answer refuses the app's login.
export const fakeConnectRefusals: Error[] = []

function fixtureStepIds(): string[] {
  return (adapterDescriptionKey().steps as AdapterStepInfo[]).map((step) => step.id)
}

export function resetAdapterRunFakes(): void {
  fakeSandboxes.length = 0
  fakeSessions.length = 0
  fakeStepBehaviours.clear()
  fakeCommandAnswers.clear()
  fakeCommandFailures.clear()
  fakeConnectRefusals.length = 0
  fakeServedStepIds.splice(0, fakeServedStepIds.length, ...fixtureStepIds())
}

resetAdapterRunFakes()

function stepInfoOf(stepId: string): AdapterStepInfo {
  return { id: stepId, label: `Label ${stepId}`, detail: `Detail ${stepId}` }
}

// The fixture adapter, describing and serving these steps besides its own, for code that runs the
// app's named steps (deploy-daemon, verify-enrolled, ...).
export function adapterServing(extraStepIds: string[], id = 'acme-printer'): OpenedAdapter {
  const adapter = openedAdapterFixture(id)
  fakeServedStepIds.push(...extraStepIds)
  const steps = [...adapter.metadata.steps, ...extraStepIds.map(stepInfoOf)]

  return { ...adapter, metadata: { ...adapter.metadata, steps } }
}

function servedSteps(): AdapterStepInfo[] {
  return fakeServedStepIds.map(stepInfoOf)
}

// The same refusals the real adapter job gives: nothing runs once it is closed, and a step the client
// does not serve is refused before it reaches the printer.
async function runFakeStep(sandbox: FakeSandbox, stepId: string, ctx: AdapterStepContext): Promise<{ patch: AdapterStepPatch; ip: string }> {
  if (sandbox.closed) throw new Error('The adapter job is not running')
  if (!fakeServedStepIds.includes(stepId)) throw new Error(`Adapter refused: it has no step "${stepId}"`)
  sandbox.stepsRun.push({ stepId, ctx })
  const answer = (await fakeStepBehaviours.get(stepId)?.(sandbox, ctx)) ?? {}
  sandbox.printerIp = answer.ip ?? sandbox.printerIp

  return { patch: answer.patch ?? {}, ip: sandbox.printerIp }
}

export async function openAdapterSandbox(options: AdapterSandboxOptions): Promise<AdapterSandbox> {
  if (options.clientSource.includes(BROKEN_CLIENT_MARK)) throw new Error('The adapter client did not start')
  const sandbox: FakeSandbox = { options, printerIp: options.session.host, stepsRun: [], closed: false }
  fakeSandboxes.push(sandbox)

  return {
    steps: servedSteps(),
    runStep: (stepId, ctx) => runFakeStep(sandbox, stepId, ctx),
    printerIp: () => sandbox.printerIp,
    close: () => { sandbox.closed = true },
  }
}

function fakeSession(options: SshConnectOptions): FakeSession {
  const session: FakeSession = {
    options,
    host: options.host,
    commands: [],
    closed: false,
    exec: async (command) => {
      session.commands.push(command)
      const failure = fakeCommandFailures.get(command)
      if (failure) throw failure

      return fakeCommandAnswers.get(command) ?? ''
    },
    execWithInput: async (command) => session.exec(command),
    getContent: async () => '',
    putContent: async (remotePath) => { session.commands.push(`put ${remotePath}`) },
    putBytes: async (remotePath) => { session.commands.push(`put ${remotePath}`) },
    close: () => { session.closed = true },
  }

  return session
}

export async function connect(options: SshConnectOptions): Promise<SshSession> {
  const refusal = fakeConnectRefusals.shift()
  if (refusal) throw refusal
  const session = fakeSession(options)
  fakeSessions.push(session)

  return session
}

export function stepIdsRun(): string[] {
  return fakeSandboxes.flatMap((sandbox) => sandbox.stepsRun.map((run) => run.stepId))
}
