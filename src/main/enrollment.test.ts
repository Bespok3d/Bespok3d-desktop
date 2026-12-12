// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { BrowserWindow } from 'electron'
import type { PrinterRecord } from './printers/record'
import type { EnrollProgressEvent } from './enrollment'

const hoisted = vi.hoisted(() => ({ userDataDir: '' }))

vi.mock('electron', () => ({ app: { getPath: () => hoisted.userDataDir } }))
vi.mock('./adapter-sandbox', () => import('./adapters/adapter-run.test.helpers'))
vi.mock('./ssh', () => import('./adapters/adapter-run.test.helpers'))
vi.mock('./adapters', () => ({ openUsersAdapter: vi.fn() }))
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
import { openUsersAdapter } from './adapters'
import type { OpenedAdapter } from './adapters/adapter-package'
import {
  adapterServing, fakeCommandFailures, fakeConnectRefusals, fakeSandboxes, fakeSessions, fakeStepBehaviours, resetAdapterRunFakes, stepIdsRun,
} from './adapters/adapter-run.test.helpers'
import { printerFileSays } from './adapters/fake-run.test.helpers'
import { updatePrinter } from './printers'
import { reportEvent } from './analytics'
import { reportErrorEvent } from './analytics/errors'
import { requestCancel } from './ops/cancel-requests'

const mockUpdatePrinter = vi.mocked(updatePrinter)
const fakeWin = { webContents: { send: vi.fn() } } as unknown as BrowserWindow
const PRINTER_IP = '192.168.1.100'
const CREDS = { user: 'root', password: 'pw', port: 22 }
const KEY_ACCESS = { loginKind: 'key' as const, keyPath: '/fixture/id_ed25519', escalation: 'su' as const }
const KEY_LOGIN = {
  user: 'fixture-user', password: 'fixture-user-password', port: 2222,
  access: KEY_ACCESS, keyPassphrase: 'fixture-passphrase', rootPassword: 'fixture-root-password',
}
const DAEMON_VERSION_PATH = '/opt/acme/b3d/var/lib/daemon/version.py'

const fakePrinterRecord = {
  id: 'p1', nick: 'My Printer', model: 'test', adapter: 'acme-printer', host: 'test.local',
  ip: PRINTER_IP, status: 'online' as const, installedIds: [],
}

// markEnrolled merges via a function patch; resolve it against a base record to read the fields written.
function enrolledPatch(savedRecord: Partial<PrinterRecord> = {}) {
  const patch = mockUpdatePrinter.mock.calls.at(-1)?.[1]

  return typeof patch === 'function' ? patch({ ...fakePrinterRecord, ...savedRecord }) : patch
}

function adapterEnrolling(enrollSteps: string[]): OpenedAdapter {
  const adapter = adapterServing(enrollSteps)

  return { ...adapter, metadata: { ...adapter.metadata, enrollSteps } }
}

function enrollingWith(enrollSteps: string[]): void {
  vi.mocked(openUsersAdapter).mockResolvedValue(adapterEnrolling(enrollSteps))
}

function cancelledWhileFetching(enrollSteps: string[]): void {
  vi.mocked(openUsersAdapter).mockImplementation(async () => {
    requestCancel('p1')

    return adapterEnrolling(enrollSteps)
  })
}

function failingStep(stepId: string, stepError: Error): void {
  fakeStepBehaviours.set(stepId, async () => { throw stepError })
}

function failingOnce(stepId: string, stepError: Error): void {
  fakeStepBehaviours.set(stepId, async () => {
    fakeStepBehaviours.delete(stepId)
    throw stepError
  })
}

function lastProgressEvent(): EnrollProgressEvent {
  return vi.mocked(fakeWin.webContents.send).mock.calls.at(-1)?.[1] as EnrollProgressEvent
}

function stepContextsSent(stepId: string) {
  return fakeSandboxes.flatMap((sandbox) => sandbox.stepsRun).filter((run) => run.stepId === stepId).map((run) => run.ctx)
}

// The retry waits between attempts, so the clock is run forward until the enrollment has settled.
async function enrolledThroughRetries(enrolling: Promise<void>): Promise<void> {
  await vi.runAllTimersAsync()
  await enrolling
}

beforeEach(() => {
  vi.clearAllMocks()
  resetAdapterRunFakes()
  hoisted.userDataDir = mkdtempSync(join(tmpdir(), 'b3d-enrollment-'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('checkSsh', () => {
  it('returns ok:true when the connection and echo succeed', async () => {
    expect(await checkSsh('192.168.1.1', CREDS)).toEqual({ ok: true })
  })

  it('returns ok:false with the error message when connect throws', async () => {
    fakeConnectRefusals.push(new Error('Connection refused'))
    const result = await checkSsh('192.168.1.1', CREDS)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('Connection refused')
  })

  it('closes the session when the printer logs in but the echo fails', async () => {
    fakeCommandFailures.set('echo ok', new Error('Channel open failure'))
    const result = await checkSsh('192.168.1.1', CREDS)
    expect(result).toEqual({ ok: false, error: 'Channel open failure' })
    expect(fakeSessions[0].closed).toBe(true)
  })

  it('logs in with the whole login, so a key login is tried with its key', async () => {
    await checkSsh('192.168.1.1', KEY_LOGIN)
    expect(fakeSessions[0].options).toStrictEqual({ ...KEY_LOGIN, host: '192.168.1.1' })
  })
})

describe('enrollPrinter saves the login port and access', () => {
  beforeEach(() => enrollingWith(['step-a']))

  it('saves the port of the owner\'s own login, so later checks ask the printer on that port', async () => {
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', { ...CREDS, port: 2222 })
    expect(enrolledPatch({ customSshCredentials: true })).toMatchObject({ sshPort: 2222 })
  })

  it('keeps the saved own-login port when the factory login enrolls, so the own login still answers on it', async () => {
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', { ...CREDS, port: 22 })
    expect(enrolledPatch({ customSshCredentials: false, sshPort: 2222 })).toMatchObject({ sshPort: 2222 })
  })

  it('saves the login kind, key file and way to root of the owner\'s own login', async () => {
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', KEY_LOGIN)
    expect(enrolledPatch({ customSshCredentials: true })).toMatchObject({ sshAccess: KEY_ACCESS })
  })

  it('keeps the saved own-login access when the factory login enrolls', async () => {
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS)
    expect(enrolledPatch({ customSshCredentials: false, sshAccess: KEY_ACCESS })).toMatchObject({ sshAccess: KEY_ACCESS })
    expect(enrolledPatch({ customSshCredentials: false })).toMatchObject({ sshAccess: undefined })
  })
})

describe('enrollPrinter keeps the login secrets away from the adapter', () => {
  it('tells the adapter nothing of the login, only who the printer is and what the app holds for it', async () => {
    enrollingWith(['step-a'])
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', KEY_LOGIN)
    const adapterContext = stepContextsSent('step-a')[0]
    expect(adapterContext).not.toHaveProperty('credentials')
    expect(JSON.stringify(adapterContext)).not.toMatch(/fixture-user|fixture-passphrase|fixture-root-password|id_ed25519/)
  })

  it('opens the app\'s session with the whole login, at the printer\'s address', async () => {
    enrollingWith(['step-a'])
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', KEY_LOGIN)
    expect(fakeSessions[0].options).toStrictEqual({ ...KEY_LOGIN, host: PRINTER_IP })
  })

  it('reaches the printer at the address a step moved it to, for later steps and a retry', async () => {
    vi.useFakeTimers()
    enrollingWith(['step-a', 'step-b'])
    fakeStepBehaviours.set('step-a', async () => ({ ip: '192.168.1.200' }))
    failingOnce('step-b', new Error('Connection closed'))
    await enrolledThroughRetries(enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', KEY_LOGIN))
    expect(stepContextsSent('step-b').map((ctx) => ctx.ip)).toEqual(['192.168.1.200', '192.168.1.200'])
    expect(fakeSessions.at(-1)?.options).toStrictEqual({ ...KEY_LOGIN, host: '192.168.1.200' })
  })

  it('retries at the address the printer came back on when the step broke after the reboot', async () => {
    vi.useFakeTimers()
    enrollingWith(['step-a'])
    fakeStepBehaviours.set('step-a', async (sandbox) => {
      fakeStepBehaviours.delete('step-a')
      sandbox.printerIp = '192.168.1.200'
      throw new Error('Connection closed')
    })
    await enrolledThroughRetries(enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', KEY_LOGIN))
    expect(stepContextsSent('step-a').map((ctx) => ctx.ip)).toEqual([PRINTER_IP, '192.168.1.200'])
    expect(enrolledPatch()).toMatchObject({ status: 'managed' })
  })
})

describe('enrollPrinter', () => {
  it('runs all steps in order, closes the run, and saves the printer as managed on success', async () => {
    enrollingWith(['step-a', 'step-b'])
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS)
    expect(stepIdsRun()).toEqual(['step-a', 'step-b'])
    expect(fakeSandboxes[0].closed).toBe(true)
    expect(enrolledPatch()).toMatchObject({ status: 'managed' })
  })

  it('stops at the failed step, closes the run, and does not save the printer as managed', async () => {
    enrollingWith(['step-a', 'step-b'])
    failingStep('step-a', new Error('SSH failed'))
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS)
    expect(stepIdsRun()).toEqual(['step-a'])
    expect(fakeSandboxes[0].closed).toBe(true)
    expect(mockUpdatePrinter).not.toHaveBeenCalled()
  })

  it('skips steps before retryFromStepId', async () => {
    enrollingWith(['step-a', 'step-b', 'step-c'])
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS, 'step-b')
    expect(stepIdsRun()).toEqual(['step-b', 'step-c'])
  })

  it('retries a step that lost the printer on a fresh sandbox and succeeds on the next attempt', async () => {
    vi.useFakeTimers()
    enrollingWith(['step-a'])
    failingOnce('step-a', Object.assign(new Error('Connection closed'), { code: 'ECONNRESET' }))
    await enrolledThroughRetries(enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS))
    expect(fakeSandboxes.map((sandbox) => sandbox.stepsRun.length)).toEqual([1, 1])
    expect(fakeSandboxes.every((sandbox) => sandbox.closed)).toBe(true)
    expect(enrolledPatch()).toMatchObject({ status: 'managed' })
  })
})

describe('a printer that does not answer when the enrollment starts', () => {
  it('fails the step the enrollment starts from, where the user can try it again', async () => {
    vi.useFakeTimers()
    enrollingWith(['step-a', 'step-b'])
    fakeConnectRefusals.push(...[1, 2, 3].map(() => new Error('Timed out while waiting for handshake')))
    await enrolledThroughRetries(enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS, 'step-b'))
    expect(lastProgressEvent()).toMatchObject({ stepId: 'step-b', stepIndex: 1, status: 'failed', error: 'Timed out while waiting for handshake' })
    expect(vi.mocked(reportErrorEvent).mock.calls[0][1]).toBe('enrollment')
    expect(mockUpdatePrinter).not.toHaveBeenCalled()
  })

  it('tries again when the printer answers on a later attempt', async () => {
    vi.useFakeTimers()
    enrollingWith(['step-a'])
    fakeConnectRefusals.push(new Error('Timed out while waiting for handshake'))
    await enrolledThroughRetries(enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS))
    expect(enrolledPatch()).toMatchObject({ status: 'managed' })
  })

  it('does not try again when the printer refused the login', async () => {
    enrollingWith(['step-a'])
    fakeConnectRefusals.push(new Error('All configured authentication methods failed'))
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS)
    expect(lastProgressEvent()).toMatchObject({ stepId: 'step-a', status: 'failed' })
    expect(fakeSandboxes).toHaveLength(0)
  })
})

describe('a cancel around the start of an enrollment', () => {
  it('forgets the cancel the last job left, so this enrollment runs', async () => {
    enrollingWith(['step-a'])
    requestCancel('p1')
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS)
    expect(stepIdsRun()).toEqual(['step-a'])
  })

  it('stops before the first step when the user cancelled while the adapter was fetched', async () => {
    cancelledWhileFetching(['step-a'])
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS)
    expect(stepIdsRun()).toEqual([])
    expect(lastProgressEvent().status).toBe('cancelled')
    expect(mockUpdatePrinter).not.toHaveBeenCalled()
  })
})

describe('what counts as an enrolled printer', () => {
  it('counts an enrollment only once the printer is actually enrolled', async () => {
    enrollingWith(['step-a'])
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS)
    expect(reportEvent).toHaveBeenCalledTimes(1)
    expect(reportEvent).toHaveBeenCalledWith('printer_enrolled', {})
  })

  it('counts nothing when a step refused, because the user has no enrolled printer', async () => {
    enrollingWith(['step-a'])
    failingStep('step-a', new Error('SSH failed'))
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS)
    expect(reportEvent).not.toHaveBeenCalled()
  })
})

describe('an enrollment that did not work', () => {
  it('says a printer failed to enrol, and what kind of failure it was', async () => {
    enrollingWith(['step-a'])
    failingStep('step-a', new TypeError('SSH failed'))
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS)
    expect(reportErrorEvent).toHaveBeenCalledTimes(1)
    expect(vi.mocked(reportErrorEvent).mock.calls[0][1]).toBe('enrollment')
  })

  it('says nothing about failures when the printer enrolled', async () => {
    enrollingWith(['step-a'])
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS)
    expect(reportErrorEvent).not.toHaveBeenCalled()
  })
})

// After a firmware update the printer's daemon is not running, so only the files it left on the disk
// can say which daemon it has.
function printerWithDaemonOnDisk(installedVersion: string): void {
  printerFileSays(DAEMON_VERSION_PATH, `DAEMON_VERSION = "${installedVersion}"\n`)
}

describe('a recovery after a firmware update', () => {
  beforeEach(() => enrollingWith(['deploy-daemon', 'start-daemon']))

  it('keeps the newer daemon the printer already has instead of putting an older one over it', async () => {
    printerWithDaemonOnDisk('0.14.1')
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS)
    expect(stepIdsRun()).toEqual(['start-daemon'])
    expect(enrolledPatch()).toMatchObject({ status: 'managed' })
  })

  it.each(['0.14.0', '0.13.9'])('deploys over a printer that has daemon %s, the same or older', async (installedVersion) => {
    printerWithDaemonOnDisk(installedVersion)
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS)
    expect(stepIdsRun()).toEqual(['deploy-daemon', 'start-daemon'])
  })

  it('deploys on a printer with no daemon on it', async () => {
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS)
    expect(stepIdsRun()).toEqual(['deploy-daemon', 'start-daemon'])
  })

  it('asks the adapter to send only the daemon files whose checksum differs from the printer\'s', async () => {
    printerWithDaemonOnDisk('0.14.0')
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS)
    expect(stepContextsSent('deploy-daemon')[0]).toMatchObject({ sendChangedFilesOnly: true })
  })

  it('deploys this app\'s daemon over a newer one when the owner forced it', async () => {
    printerWithDaemonOnDisk('0.14.1')
    await enrollPrinter(fakeWin, 'p1', PRINTER_IP, 'acme-printer', CREDS, undefined, true)
    expect(stepIdsRun()).toContain('deploy-daemon')
  })
})
