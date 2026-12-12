// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ADAPTER_SDK_VERSION, type AdapterStepContext, type HostMessage } from '@bespok3d/contract/adapter-sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { fakeSshSession } from './fake-ssh-session'
import { AdapterJob, type AdapterJobOptions, type SandboxConnection } from './job'
import type { SdkHost } from './sdk-handlers'

const PRINTER_IP = '192.0.2.10'
const HANDSHAKE_LIMIT_MS = 30_000
const STEP_LIMIT_MS = 3_600_000
const EXEC_LIMIT_MS = 600_000
const STEPS = [{ id: 'upload', label: 'Upload', detail: 'Copies the files' }]
const SANDBOX_REPORT = { kind: 'sandbox-report', sandboxed: true }
const HELLO = { kind: 'hello', sdkVersion: ADAPTER_SDK_VERSION, steps: STEPS }
const LOST_CONNECTION = { message: 'Connection closed', code: 'ECONNRESET' }

interface FakeConnection extends SandboxConnection {
  sent: HostMessage[]
  closed: boolean
  deliver: (data: unknown) => void
  dropPort: () => void
}

interface JobUnderTest {
  job: AdapterJob
  connection: FakeConnection
  session: ReturnType<typeof fakeSshSession>
  teardown: ReturnType<typeof vi.fn>
}

function fakeConnection(): FakeConnection {
  const messageListeners: ((data: unknown) => void)[] = []
  const closeListeners: (() => void)[] = []
  const connection: FakeConnection = {
    sent: [],
    closed: false,
    onMessage: (listener) => void messageListeners.push(listener),
    onClose: (listener) => void closeListeners.push(listener),
    post: (message) => void connection.sent.push(message),
    close: () => {
      connection.closed = true
    },
    deliver: (data) => messageListeners.forEach((listener) => listener(data)),
    dropPort: () => closeListeners.forEach((listener) => listener()),
  }

  return connection
}

function fakeHost(session: ReturnType<typeof fakeSshSession>): SdkHost {
  return {
    currentSession: () => session,
    waitBack: async () => ({ ip: PRINTER_IP }),
    packageFiles: { read: async () => new Uint8Array(), list: async () => [] },
    daemonPackage: { read: async () => new Uint8Array() },
    onProgress: vi.fn(),
    onLog: vi.fn(),
  }
}

function startJob(overrides: Partial<AdapterJobOptions> = {}): JobUnderTest {
  const connection = fakeConnection()
  const session = fakeSshSession(PRINTER_IP)
  const teardown = vi.fn()
  const job = new AdapterJob({
    connection,
    host: fakeHost(session),
    osSandboxOn: true,
    stepLimitMs: STEP_LIMIT_MS,
    handshakeLimitMs: HANDSHAKE_LIMIT_MS,
    teardown,
    ...overrides,
  })

  return { job, connection, session, teardown }
}

async function readyJob(): Promise<JobUnderTest> {
  const underTest = startJob()
  underTest.connection.deliver(SANDBOX_REPORT)
  underTest.connection.deliver(HELLO)
  await underTest.job.ready

  return underTest
}

function stepContext(): AdapterStepContext {
  const secrets = { sshPassword: 'not for the client', appPrivateKey: 'not for the client' }

  return { printerId: 'printer-1', ip: PRINTER_IP, daemonToken: 'token', ...secrets } as unknown as AdapterStepContext
}

function lastRunId(connection: FakeConnection): number {
  const runStep = connection.sent.filter((message) => message.kind === 'run-step').at(-1)

  return runStep?.kind === 'run-step' ? runStep.runId : 0
}

function expectTornDown(underTest: JobUnderTest): void {
  expect(underTest.teardown).toHaveBeenCalledTimes(1)
  expect(underTest.connection.closed).toBe(true)
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('adapter job: steps and SDK calls', () => {
  it('runs a declared step with only the client-safe context fields and returns its patch', async () => {
    const { job, connection } = await readyJob()
    const stepResult = job.runStep('upload', stepContext())
    connection.deliver({ kind: 'step-done', runId: lastRunId(connection), patch: { overlayWasActive: true } })

    await expect(stepResult).resolves.toEqual({ overlayWasActive: true })
    expect(connection.sent[0]).toEqual({
      kind: 'run-step', runId: 1, stepId: 'upload', ctx: { printerId: 'printer-1', ip: PRINTER_IP, daemonToken: 'token' },
    })
  })

  it('answers an SDK call from the job printer session only', async () => {
    const { job, connection, session } = await readyJob()
    void job.runStep('upload', stepContext())
    connection.deliver({ kind: 'call', callId: 7, method: 'printer.exec', args: ['uptime'] })
    await vi.advanceTimersByTimeAsync(0)

    expect(session.exec).toHaveBeenCalledWith('uptime')
    expect(connection.sent).toContainEqual({ kind: 'call-result', callId: 7, ok: true, value: `ran uptime on ${PRINTER_IP}` })
  })

  it('refuses SDK calls while no step runs', async () => {
    const { connection, session } = await readyJob()
    connection.deliver({ kind: 'call', callId: 3, method: 'printer.exec', args: ['reboot'] })

    expect(session.exec).not.toHaveBeenCalled()
    expect(connection.sent).toContainEqual({ kind: 'call-result', callId: 3, ok: false, error: 'No adapter step is running' })
  })
})

describe('adapter job: call limits and patches', () => {
  it('fails an SDK call that runs past its limit', async () => {
    const { job, connection, session } = await readyJob()
    session.exec.mockReturnValue(new Promise(() => undefined))
    void job.runStep('upload', stepContext())
    connection.deliver({ kind: 'call', callId: 4, method: 'printer.exec', args: ['sleep 3600'] })
    await vi.advanceTimersByTimeAsync(EXEC_LIMIT_MS)

    expect(connection.sent).toContainEqual({ kind: 'call-result', callId: 4, ok: false, error: 'printer.exec timed out after 600 s' })
  })

  it('refuses a step that ends while one of its SDK calls still runs', async () => {
    const underTest = await readyJob()
    underTest.session.exec.mockReturnValue(new Promise(() => undefined))
    const stepResult = underTest.job.runStep('upload', stepContext())
    underTest.connection.deliver({ kind: 'call', callId: 5, method: 'printer.exec', args: ['sleep 60'] })
    underTest.connection.deliver({ kind: 'step-done', runId: lastRunId(underTest.connection), patch: {} })

    await expect(stepResult).rejects.toThrow('ended a step while its SDK calls were still running')
    expectTornDown(underTest)
  })

  it('accepts a step end once its SDK calls are answered', async () => {
    const { job, connection } = await readyJob()
    const stepResult = job.runStep('upload', stepContext())
    connection.deliver({ kind: 'call', callId: 6, method: 'printer.exec', args: ['uptime'] })
    await vi.advanceTimersByTimeAsync(0)
    connection.deliver({ kind: 'step-done', runId: lastRunId(connection), patch: {} })

    await expect(stepResult).resolves.toEqual({})
  })

  it('fails the step on a patch with fields the app did not ask for, and keeps the job', async () => {
    const { job, connection } = await readyJob()
    const stepResult = job.runStep('upload', stepContext())
    connection.deliver({ kind: 'step-done', runId: lastRunId(connection), patch: { ip: '192.0.2.99' } })

    await expect(stepResult).rejects.toThrow('returned a bad patch')
    expect(connection.closed).toBe(false)
  })

  it('refuses a step the client did not declare, without asking the client', async () => {
    const { job, connection } = await readyJob()

    await expect(job.runStep('format-disk', stepContext())).rejects.toThrow('Adapter refused')
    expect(connection.sent).toEqual([])
  })
})

describe('adapter job: crash, hang and over-limit end with the lost connection error', () => {
  it('a crashed renderer fails the running step and tears everything down', async () => {
    const underTest = await readyJob()
    const stepResult = underTest.job.runStep('upload', stepContext())
    underTest.job.lose('renderer gone: crashed')

    await expect(stepResult).rejects.toMatchObject(LOST_CONNECTION)
    expectTornDown(underTest)
  })

  it('a closed port counts as a crash', async () => {
    const underTest = await readyJob()
    const stepResult = underTest.job.runStep('upload', stepContext())
    underTest.connection.dropPort()

    await expect(stepResult).rejects.toMatchObject(LOST_CONNECTION)
    expectTornDown(underTest)
  })

  it('a client that never completes the handshake is dropped at the handshake limit', async () => {
    const underTest = startJob()
    const ready = expect(underTest.job.ready).rejects.toMatchObject(LOST_CONNECTION)
    await vi.advanceTimersByTimeAsync(HANDSHAKE_LIMIT_MS)

    await ready
    expectTornDown(underTest)
  })

  it('a step over its time limit is ended', async () => {
    const underTest = await readyJob()
    const stepResult = expect(underTest.job.runStep('upload', stepContext())).rejects.toMatchObject(LOST_CONNECTION)
    await vi.advanceTimersByTimeAsync(STEP_LIMIT_MS)

    await stepResult
    expectTornDown(underTest)
  })

  it('after the end, nothing more is sent and no step starts', async () => {
    const underTest = await readyJob()
    underTest.job.lose('renderer unresponsive')
    underTest.connection.deliver({ kind: 'call', callId: 9, method: 'printer.exec', args: ['uptime'] })

    await expect(underTest.job.runStep('upload', stepContext())).rejects.toMatchObject(LOST_CONNECTION)
    expect(underTest.connection.sent).toEqual([])
    expect(underTest.session.exec).not.toHaveBeenCalled()
  })
})

describe('adapter job: fails closed', () => {
  it('refuses a client built for a newer SDK, and no step runs', async () => {
    const underTest = startJob()
    underTest.connection.deliver(SANDBOX_REPORT)
    underTest.connection.deliver({ ...HELLO, sdkVersion: ADAPTER_SDK_VERSION + 1 })

    await expect(underTest.job.ready).rejects.toThrow(`adapter SDK ${ADAPTER_SDK_VERSION + 1}`)
    await expect(underTest.job.runStep('upload', stepContext())).rejects.toThrow('Adapter refused')
    expect(underTest.connection.sent).toEqual([])
    expectTornDown(underTest)
  })

  it('with the sandbox check false, no step runs', async () => {
    const underTest = startJob()
    underTest.connection.deliver({ kind: 'sandbox-report', sandboxed: false })
    underTest.connection.deliver(HELLO)

    await expect(underTest.job.ready).rejects.toThrow('Adapter refused: its renderer is not sandboxed')
    expect(underTest.connection.sent).toEqual([])
    expectTornDown(underTest)
  })

  it('with the OS sandbox switched off for the app, no step runs', async () => {
    const underTest = startJob({ osSandboxOn: false })
    underTest.connection.deliver(SANDBOX_REPORT)
    underTest.connection.deliver(HELLO)

    await expect(underTest.job.ready).rejects.toThrow('Adapter refused: the app runs with the OS sandbox switched off')
    await expect(underTest.job.runStep('upload', stepContext())).rejects.toThrow('Adapter refused')
    expect(underTest.connection.sent).toEqual([])
    expectTornDown(underTest)
  })

  it('refuses a client that speaks before the sandbox report, and no step runs', async () => {
    const underTest = startJob()
    underTest.connection.deliver(HELLO)
    underTest.connection.deliver(SANDBOX_REPORT)

    await expect(underTest.job.ready).rejects.toThrow('Adapter refused: its renderer is not sandboxed')
    await expect(underTest.job.runStep('upload', stepContext())).rejects.toThrow('Adapter refused')
    expect(underTest.connection.sent).toEqual([])
    expectTornDown(underTest)
  })
})

describe('adapter job: refuses bad messages', () => {
  it('refuses a malformed message', async () => {
    const underTest = await readyJob()
    underTest.connection.deliver({ kind: 'call', callId: 'one', method: 'printer.exec', args: [] })

    await expect(underTest.job.runStep('upload', stepContext())).rejects.toThrow('sent a malformed message')
  })

  it('refuses a step end for a step that is not running', async () => {
    const underTest = await readyJob()
    underTest.connection.deliver({ kind: 'step-done', runId: 5, patch: {} })

    await expect(underTest.job.runStep('upload', stepContext())).rejects.toThrow('ended a step that was not running')
  })
})
