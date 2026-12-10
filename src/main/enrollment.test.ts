// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PrinterRecord } from './printers/record'
import type { BrowserWindow } from 'electron'
import type { SshSession } from './ssh'
import type { EnrollStep } from './adapter-loader'

vi.mock('./ssh', async () => ({ connect: vi.fn(), createPersistentSession: vi.fn(), shellQuote: (await vi.importActual<typeof import('./ssh')>('./ssh')).shellQuote }))
vi.mock('./adapter-loader', () => ({ getAdapter: vi.fn() }))
vi.mock('./printers', () => ({ updatePrinter: vi.fn(), loadPrinters: vi.fn(() => []) }))
vi.mock('./analytics', () => ({ reportEvent: vi.fn() }))
vi.mock('./store/system-package', () => ({ openSystemPackage: vi.fn(async () => ({ version: '0.14.0' })) }))
vi.mock('./analytics/errors', () => ({ reportErrorEvent: vi.fn() }))
vi.mock('./keys', () => ({ listKeys: vi.fn().mockReturnValue([]) }))
vi.mock('./settings', () => ({
  loadSettings: () => ({ pgpEnabled: false, clientId: 'test-client' }),
  clientId: () => 'test-client',
}))

import { checkSsh, enrollPrinter } from './enrollment'
import { connect, createPersistentSession } from './ssh'
import { getAdapter } from './adapter-loader'
import { updatePrinter } from './printers'
import { reportEvent } from './analytics'
import { reportErrorEvent } from './analytics/errors'

const mockReportEvent = vi.mocked(reportEvent)
const mockConnect = vi.mocked(connect)
const mockCreatePersistentSession = vi.mocked(createPersistentSession)
const mockGetAdapter = vi.mocked(getAdapter)
const mockUpdatePrinter = vi.mocked(updatePrinter)

// markEnrolled merges via a function patch; resolve it against a base record to read the fields written.
function enrolledPatch(savedRecord: Partial<PrinterRecord> = {}) {
  const patch = mockUpdatePrinter.mock.calls.at(-1)?.[1]

  return typeof patch === 'function' ? patch({ ...fakePrinterRecord, ...savedRecord }) : patch
}

function mockSession(overrides: Partial<SshSession> = {}): SshSession {
  return { host: 'test.local', exec: vi.fn().mockResolvedValue('ok'), execWithInput: vi.fn(), getContent: vi.fn(), putContent: vi.fn(), putBytes: vi.fn(), close: vi.fn(), ...overrides }
}

function mockStep(id: string, runImpl = vi.fn().mockResolvedValue(undefined)): EnrollStep {
  return { id, label: `Label ${id}`, detail: `Detail ${id}`, run: runImpl }
}

function mockAdapter(steps: EnrollStep[]) {
  return {
    id: 'test', title: 'Test', vendor: 'Test', version: '1.0.0', jinniVersion: '0.1.6',
    jinniPackage: 'bespok3d-jinni-test', restartSeconds: 42, description: '',
    defaults: { sshUser: 'root', sshPort: 22, sshPasswordHint: '', runtimeUser: 'user' },
    envVars: [], enrollSteps: steps, verifyEnrolled: vi.fn().mockResolvedValue(true),
    lifecycle: { deactivate: [], reactivate: [], remove: [], reboot: [] },
    readDaemonLog: vi.fn().mockResolvedValue(''),
    workspaceRoot: vi.fn().mockResolvedValue('/tmp/bespok3d-test'),
  }
}

const fakePrinterRecord = {
  id: 'p1', nick: 'My Printer', model: 'test', adapter: 'test', host: 'test.local',
  ip: '192.168.1.100', status: 'online' as const, installedIds: [],
}

const fakeWin = { webContents: { send: vi.fn() } } as unknown as BrowserWindow
const CREDS = { user: 'root', password: 'pw', port: 22 }
const KEY_ACCESS = { loginKind: 'key' as const, keyPath: '/fixture/id_ed25519', escalation: 'su' as const }
const KEY_LOGIN = {
  user: 'fixture-user', password: 'fixture-user-password', port: 2222,
  access: KEY_ACCESS, keyPassphrase: 'fixture-passphrase', rootPassword: 'fixture-root-password',
}

beforeEach(() => {
  vi.clearAllMocks()
  mockConnect.mockResolvedValue(mockSession())
  mockCreatePersistentSession.mockReturnValue(mockSession())
})

describe('checkSsh', () => {
  it('returns ok:true when the connection and echo succeed', async () => {
    const result = await checkSsh('192.168.1.1', CREDS)
    expect(result).toEqual({ ok: true })
  })

  it('returns ok:false with the error message when connect throws', async () => {
    mockConnect.mockRejectedValue(new Error('Connection refused'))
    const result = await checkSsh('192.168.1.1', CREDS)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('Connection refused')
  })

  it('logs in with the whole login, so a key login is tried with its key', async () => {
    await checkSsh('192.168.1.1', KEY_LOGIN)
    expect(mockConnect).toHaveBeenCalledWith({ ...KEY_LOGIN, host: '192.168.1.1' })
  })
})

describe('enrollPrinter saves the login port', () => {
  it('saves the port of the owner\'s own login, so later checks ask the printer on that port', async () => {
    mockGetAdapter.mockReturnValue(mockAdapter([mockStep('step-a')]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', { ...CREDS, port: 2222 })

    expect(enrolledPatch({ customSshCredentials: true })).toMatchObject({ sshPort: 2222 })
  })

  it('keeps the saved own-login port when the factory login enrolls, so the own login still answers on it', async () => {
    mockGetAdapter.mockReturnValue(mockAdapter([mockStep('step-a')]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', { ...CREDS, port: 22 })

    expect(enrolledPatch({ customSshCredentials: false, sshPort: 2222 })).toMatchObject({ sshPort: 2222 })
  })
})

describe('enrollPrinter saves how the printer is logged in to', () => {
  it('saves the login kind, key file and way to root of the owner\'s own login', async () => {
    mockGetAdapter.mockReturnValue(mockAdapter([mockStep('step-a')]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', KEY_LOGIN)

    expect(enrolledPatch({ customSshCredentials: true })).toMatchObject({ sshAccess: KEY_ACCESS })
  })

  it('keeps the saved own-login access when the factory login enrolls', async () => {
    mockGetAdapter.mockReturnValue(mockAdapter([mockStep('step-a')]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', CREDS)

    expect(enrolledPatch({ customSshCredentials: false, sshAccess: KEY_ACCESS })).toMatchObject({ sshAccess: KEY_ACCESS })
    expect(enrolledPatch({ customSshCredentials: false })).toMatchObject({ sshAccess: undefined })
  })
})

describe('enrollPrinter keeps the login secrets away from the adapter', () => {
  it('tells the adapter only the user and port, never the password sudo asks for', async () => {
    const step = mockStep('step-a')
    mockGetAdapter.mockReturnValue(mockAdapter([step]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', KEY_LOGIN)

    const adapterContext = vi.mocked(step.run).mock.calls[0][1]
    expect(adapterContext.credentials).toStrictEqual({ user: 'fixture-user', password: '', port: 2222 })
    expect(JSON.stringify(adapterContext)).not.toMatch(/fixture-user-password|fixture-passphrase|fixture-root-password|id_ed25519/)
  })

  it('opens the enrollment session with the whole login, at the address the adapter last moved to', async () => {
    const movingStep = mockStep('step-a', vi.fn(async (_ssh, ctx) => { ctx.ip = '192.168.1.200' }))
    mockGetAdapter.mockReturnValue(mockAdapter([movingStep]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', KEY_LOGIN)

    const sessionLogin = mockCreatePersistentSession.mock.calls[0][0]
    expect(sessionLogin()).toStrictEqual({ ...KEY_LOGIN, host: '192.168.1.200' })
  })
})

describe('enrollPrinter', () => {
  it('runs all steps in order and saves the printer as managed on success', async () => {
    const stepA = mockStep('step-a')
    const stepB = mockStep('step-b')
    mockGetAdapter.mockReturnValue(mockAdapter([stepA, stepB]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', CREDS)

    expect(stepA.run).toHaveBeenCalledOnce()
    expect(stepB.run).toHaveBeenCalledOnce()
    expect(enrolledPatch()).toMatchObject({ status: 'managed' })
  })

  it('stops at the failed step and does not save the printer as managed', async () => {
    const failingStep = mockStep('step-a', vi.fn().mockRejectedValue(new Error('SSH failed')))
    const skippedStep = mockStep('step-b')
    mockGetAdapter.mockReturnValue(mockAdapter([failingStep, skippedStep]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', CREDS)

    expect(skippedStep.run).not.toHaveBeenCalled()
    expect(mockUpdatePrinter).not.toHaveBeenCalled()
  })

  it('skips steps before retryFromStepId', async () => {
    const stepA = mockStep('step-a')
    const stepB = mockStep('step-b')
    const stepC = mockStep('step-c')
    mockGetAdapter.mockReturnValue(mockAdapter([stepA, stepB, stepC]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', CREDS, 'step-b')

    expect(stepA.run).not.toHaveBeenCalled()
    expect(stepB.run).toHaveBeenCalledOnce()
    expect(stepC.run).toHaveBeenCalledOnce()
  })

  it('retries the step on a connection error and succeeds on the next attempt', async () => {
    const connectionError = Object.assign(new Error('Connection closed'), { code: 'ECONNRESET' })
    const retryStep = mockStep('step-a', vi.fn()
      .mockRejectedValueOnce(connectionError)
      .mockResolvedValueOnce(undefined))
    mockGetAdapter.mockReturnValue(mockAdapter([retryStep]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', CREDS)

    expect(retryStep.run).toHaveBeenCalledTimes(2)
    expect(enrolledPatch()).toMatchObject({ status: 'managed' })
  })
})

describe('what counts as an enrolled printer', () => {
  it('counts an enrollment only once the printer is actually enrolled', async () => {
    mockGetAdapter.mockReturnValue(mockAdapter([mockStep('step-a')]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', CREDS)

    expect(mockReportEvent).toHaveBeenCalledTimes(1)
    expect(mockReportEvent).toHaveBeenCalledWith('printer_enrolled', {})
  })

  it('counts nothing when a step refused, because the user has no enrolled printer', async () => {
    mockGetAdapter.mockReturnValue(mockAdapter([mockStep('step-a', vi.fn().mockRejectedValue(new Error('SSH failed')))]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', CREDS)

    expect(mockReportEvent).not.toHaveBeenCalled()
  })
})

describe('an enrollment that did not work', () => {
  it('says a printer failed to enrol, and what kind of failure it was', async () => {
    mockGetAdapter.mockReturnValue(mockAdapter([mockStep('step-a', vi.fn().mockRejectedValue(new TypeError('SSH failed')))]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', CREDS)

    expect(vi.mocked(reportErrorEvent)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(reportErrorEvent).mock.calls[0][1]).toBe('enrollment')
  })

  it('says nothing about failures when the printer enrolled', async () => {
    mockGetAdapter.mockReturnValue(mockAdapter([mockStep('step-a')]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', CREDS)

    expect(vi.mocked(reportErrorEvent)).not.toHaveBeenCalled()
  })
})

// After a firmware update the printer's daemon is not running, so only the files it left on the disk
// can say which daemon it has.
function printerWithDaemonOnDisk(installedVersion: string): void {
  mockCreatePersistentSession.mockReturnValue(mockSession({
    exec: vi.fn(async (command: string) => (command.includes('version.py') ? `DAEMON_VERSION = "${installedVersion}"\n` : 'ok')),
  }))
}

describe('a recovery after a firmware update', () => {
  it('keeps the newer daemon the printer already has instead of putting an older one over it', async () => {
    var deployDaemon = mockStep('deploy-daemon')
    var startDaemon = mockStep('start-daemon')
    printerWithDaemonOnDisk('0.14.1')
    mockGetAdapter.mockReturnValue(mockAdapter([deployDaemon, startDaemon]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', CREDS)

    expect(deployDaemon.run).not.toHaveBeenCalled()
    expect(startDaemon.run).toHaveBeenCalledOnce()
    expect(enrolledPatch()).toMatchObject({ status: 'managed' })
  })

  it.each(['0.14.0', '0.13.9'])('deploys over a printer that has daemon %s, the same or older', async (installedVersion) => {
    var deployDaemon = mockStep('deploy-daemon')
    printerWithDaemonOnDisk(installedVersion)
    mockGetAdapter.mockReturnValue(mockAdapter([deployDaemon]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', CREDS)

    expect(deployDaemon.run).toHaveBeenCalledOnce()
  })

  it('deploys on a printer with no daemon on it', async () => {
    var deployDaemon = mockStep('deploy-daemon')
    mockGetAdapter.mockReturnValue(mockAdapter([deployDaemon]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', CREDS)

    expect(deployDaemon.run).toHaveBeenCalledOnce()
  })

  it('sends only the daemon files whose checksum differs from the printer\'s', async () => {
    var deployDaemon = mockStep('deploy-daemon')
    printerWithDaemonOnDisk('0.14.0')
    mockGetAdapter.mockReturnValue(mockAdapter([deployDaemon]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', CREDS)

    expect(deployDaemon.run).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ sendChangedFilesOnly: true }))
  })

  it('deploys this app\'s daemon over a newer one when the owner forced it', async () => {
    var deployDaemon = mockStep('deploy-daemon')
    printerWithDaemonOnDisk('0.14.1')
    mockGetAdapter.mockReturnValue(mockAdapter([deployDaemon]))

    await enrollPrinter(fakeWin, 'p1', '192.168.1.100', 'test', CREDS, undefined, true)

    expect(deployDaemon.run).toHaveBeenCalledOnce()
  })
})
