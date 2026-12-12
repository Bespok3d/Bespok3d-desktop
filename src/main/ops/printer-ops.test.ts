// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { EnrollProgressEvent } from '../enrollment'
import type { BatchResult } from '../daemon-client/batch-result'

// What the four printer ops are: the daemon-side work the app owns, wrapped around the device-side
// work the adapter owns. These rails drive each handler against the fixture adapter and read back the
// steps the op ran, so an adapter's lifecycle landing in the wrong place (or the app growing device
// knowledge of its own again) fails here rather than on somebody's printer.

const hoisted = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  userDataDir: '',
}))

vi.mock('../app-ipc', () => import('../app-ipc.test.helpers'))
vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, listener: (...args: unknown[]) => unknown) => { hoisted.handlers.set(channel, listener) } },
  app: { isPackaged: false, getPath: () => hoisted.userDataDir },
}))
vi.mock('../adapter-sandbox', () => import('../adapters/adapter-run.test.helpers'))
vi.mock('../ssh', () => import('../adapters/adapter-run.test.helpers'))
vi.mock('../adapters', () => ({ openUsersAdapter: vi.fn() }))
vi.mock('../adapters/escape-run', () => ({ openEscapeRun: vi.fn() }))
vi.mock('../store/system-package', () => ({ openSystemPackage: () => Promise.reject(new Error('not in this test')) }))
const stubRecord = { id: 'printer-1', adapter: 'acme-printer' }
vi.mock('../printers', () => ({
  updatePrinter: vi.fn(), removePrinter: vi.fn(), resolveLiveAddress: vi.fn().mockResolvedValue(''),
  loadPrinters: vi.fn(() => [stubRecord]), checkDaemon: vi.fn(async () => true),
}))
vi.mock('../daemon-client/status', () => ({ getManagedRecord: () => stubRecord, recordOrThrow: () => stubRecord }))
vi.mock('../daemon-client/client', () => ({ deactivateAll: vi.fn(), teardownDaemon: vi.fn(), recoverPackages: vi.fn(async () => ({ ok: true, results: [] })) }))
vi.mock('../daemon-client/feeds/install-progress', () => ({ watchInstallProgress: vi.fn(async () => vi.fn()) }))
vi.mock('../store/restore-changed-files', () => ({ restoreChangedFiles: vi.fn(async () => []) }))
vi.mock('./daemon-ops', () => ({ runRepair: vi.fn(), runUpdateDaemon: vi.fn(), runUpdateJinni: vi.fn() }))
vi.mock('./reboot-wait', () => ({ waitForThePrinterToComeBack: vi.fn() }))

import { registerPrinterOperationHandlers } from './printer-ops'
import { openUsersAdapter } from '../adapters'
import { AdapterRun } from '../adapters/adapter-run'
import type { AdapterRunTarget } from '../adapters/adapter-run'
import { adapterServing, fakeSandboxes, fakeSessions, fakeStepBehaviours, resetAdapterRunFakes } from '../adapters/adapter-run.test.helpers'
import { openEscapeRun } from '../adapters/escape-run'
import { recoverPackages, teardownDaemon } from '../daemon-client/client'
import { loadPrinters, removePrinter, updatePrinter } from '../printers'
import { restoreChangedFiles } from '../store/restore-changed-files'
import { runRepair } from './daemon-ops'
import { requestCancel } from './cancel-requests'
import { ROOT_PASSWORD_LOGIN, KEY_LOGIN_WITH_SU } from '../printers/ssh-login.test.helpers'
import type { PrinterLogin } from '../printers/ssh-login'

const progressSent = vi.fn()
const fakeWindow = { webContents: { send: progressSent } } as never
registerPrinterOperationHandlers(() => fakeWindow)

function openKeptFixture(_adapterId: string, target: AdapterRunTarget): Promise<AdapterRun> {
  return AdapterRun.open(adapterServing([]), target)
}

function cancelledWhileOpening(adapterId: string, target: AdapterRunTarget): Promise<AdapterRun> {
  requestCancel(target.ctx.printerId)

  return openKeptFixture(adapterId, target)
}

beforeEach(() => {
  vi.clearAllMocks()
  resetAdapterRunFakes()
  hoisted.userDataDir = mkdtempSync(join(tmpdir(), 'b3d-printer-ops-'))
  vi.mocked(openUsersAdapter).mockImplementation(async () => adapterServing([]))
  vi.mocked(openEscapeRun).mockImplementation(openKeptFixture)
  vi.mocked(loadPrinters).mockReturnValue([stubRecord] as never)
})

function progressEvents(): EnrollProgressEvent[] {
  return progressSent.mock.calls.map((call) => call[1] as EnrollProgressEvent)
}

function stepIdsDone(): string[] {
  return progressEvents().filter((event) => event.status === 'done').map((event) => event.stepId)
}

function runOp(channel: string, login: PrinterLogin = ROOT_PASSWORD_LOGIN, ...extra: unknown[]): unknown {
  return hoisted.handlers.get(channel)?.({}, 'printer-1', '10.0.0.5', login, ...extra)
}

async function stepIdsOf(channel: string): Promise<string[]> {
  await runOp(channel)

  return stepIdsDone()
}

describe('printer ops compose the adapter lifecycle', () => {
  it('stops the plugins first, then runs the adapter deactivate steps', async () => {
    expect(await stepIdsOf('printer:deactivate')).toEqual(['stop-plugins', 'remove-boot-hook'])
  })

  it('runs the adapter reactivate steps, then verifies and re-applies', async () => {
    expect(await stepIdsOf('printer:reactivate')).toEqual(['start-daemon', 'verify-daemon', 're-apply-plugins'])
  })

  it('tears the daemon down first, then runs the adapter removal steps', async () => {
    expect(await stepIdsOf('printer:uninstall')).toEqual(['teardown-daemon', 'remove-files'])
  })

  it('lets the adapter ask for the power cycle and waits for the printer itself', async () => {
    expect(await stepIdsOf('printer:reboot')).toEqual(['power-cycle', 'wait-for-reconnect'])
  })

  it.each(['printer:deactivate', 'printer:reactivate', 'printer:uninstall', 'printer:reboot'])('%s closes its sandbox', async (channel) => {
    await runOp(channel)

    expect(fakeSandboxes.map((sandbox) => sandbox.closed)).toEqual([true])
  })
})

describe('the way back to stock', () => {
  it('deactivates through the copy this printer last ran, never the chosen one', async () => {
    await runOp('printer:deactivate')

    expect(openEscapeRun).toHaveBeenCalledWith('acme-printer', expect.objectContaining({ ctx: expect.objectContaining({ printerId: 'printer-1' }) }))
    expect(openUsersAdapter).not.toHaveBeenCalled()
  })

  it('marks the printer deactivated only once the steps are through', async () => {
    fakeStepBehaviours.set('remove-boot-hook', async () => { throw new Error('the boot hook stayed') })

    await expect(runOp('printer:deactivate')).rejects.toThrow('the boot hook stayed')
    expect(updatePrinter).not.toHaveBeenCalled()
    expect(fakeSandboxes[0].closed).toBe(true)
  })

  it('forgets the cancel the last op left, so this one runs', async () => {
    requestCancel('printer-1')

    expect(await stepIdsOf('printer:deactivate')).toEqual(['stop-plugins', 'remove-boot-hook'])
  })

  it('stops when the user cancelled while its copy was being opened', async () => {
    vi.mocked(openEscapeRun).mockImplementation(cancelledWhileOpening)

    await expect(runOp('printer:deactivate')).rejects.toThrow('cancelled')
    expect(stepIdsDone()).toEqual([])
  })
})

describe('an adapter step reached through an op', () => {
  it('keeps the adapter label and detail so the modal reads the same as during enrolment', async () => {
    await runOp('printer:reboot')
    const powerCycle = progressEvents().find((event) => event.stepId === 'power-cycle')

    expect(powerCycle?.stepLabel).toBe('Label power-cycle')
    expect(powerCycle?.stepDetail).toBe('Detail power-cycle')
  })

  it('runs with the printer context and the adapter account, and relays the adapter progress', async () => {
    fakeStepBehaviours.set('power-cycle', async (sandbox) => { sandbox.options.onProgress('going down', 0.5) })

    await runOp('printer:reboot')

    expect(fakeSandboxes[0].stepsRun[0].ctx).toMatchObject({ printerId: 'printer-1', ip: '10.0.0.5', runtimeUser: 'lava' })
    expect(progressEvents().some((event) => event.hint === 'going down')).toBe(true)
  })
})

describe('a reboot after the printer was removed', () => {
  it('runs the adapter the caller still knows about', async () => {
    vi.mocked(loadPrinters).mockReturnValue([])

    await runOp('printer:reboot', ROOT_PASSWORD_LOGIN, 'acme-printer')

    expect(openUsersAdapter).toHaveBeenCalledWith('acme-printer')
  })

  it('refuses when neither the record nor the caller names the adapter', async () => {
    vi.mocked(loadPrinters).mockReturnValue([])

    await expect(runOp('printer:reboot')).rejects.toThrow('adapter not found')
    expect(fakeSandboxes).toEqual([])
  })
})

describe('what an op leaves behind', () => {
  it('forgets the printer once it is uninstalled', async () => {
    await runOp('printer:uninstall')

    expect(removePrinter).toHaveBeenCalledWith('printer-1')
  })

  it('keeps the printer when an adapter removal step fails', async () => {
    fakeStepBehaviours.set('remove-files', async () => { throw new Error('the files stayed') })

    await expect(runOp('printer:uninstall')).rejects.toThrow('the files stayed')
    expect(removePrinter).not.toHaveBeenCalled()
    expect(fakeSandboxes[0].closed).toBe(true)
  })

  it('re-applies no plugin when an adapter reactivate step fails', async () => {
    fakeStepBehaviours.set('start-daemon', async () => { throw new Error('the daemon did not start') })

    await expect(runOp('printer:reactivate')).rejects.toThrow('the daemon did not start')
    expect(recoverPackages).not.toHaveBeenCalled()
    expect(fakeSandboxes[0].closed).toBe(true)
  })

  it('answers which plugins the printer could not put back, after the changed files are back', async () => {
    const reapplied: BatchResult = {
      ok: false,
      results: [{ pluginId: 'example-camera', ok: false, skipped: false, reason: 'its service did not start', log: [], autoDeactivated: 'its service did not start', changedFiles: [] }],
    }
    vi.mocked(recoverPackages).mockResolvedValueOnce(reapplied)

    const answer = await runOp('printer:reactivate')

    expect(answer).toEqual(reapplied)
    expect(vi.mocked(restoreChangedFiles).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(recoverPackages).mock.invocationCallOrder[0])
  })
})

describe('the login a printer operation uses', () => {
  it('opens the session with the whole login the renderer sent', async () => {
    await runOp('printer:deactivate', KEY_LOGIN_WITH_SU)

    expect(fakeSessions[0].options).toEqual({ ...KEY_LOGIN_WITH_SU, host: '10.0.0.5' })
  })

  it('hands a repair the login and the force choice as they came', async () => {
    await hoisted.handlers.get('printer:repair')?.({}, 'printer-1', '192.0.2.10', KEY_LOGIN_WITH_SU, true)

    expect(runRepair).toHaveBeenCalledWith(fakeWindow, 'printer-1', '192.0.2.10', KEY_LOGIN_WITH_SU, true)
  })
})

describe('removing Bespok3d from the printer', () => {
  it.each([
    ['keeps settings and data unless asked', [], false],
    ['removes settings and data when the user chose it', [true], true],
  ])('%s', async (_case, extraArguments, removeData) => {
    await runOp('printer:uninstall', ROOT_PASSWORD_LOGIN, ...extraArguments)

    expect(vi.mocked(teardownDaemon).mock.calls[0][1]).toBe(removeData)
  })
})
