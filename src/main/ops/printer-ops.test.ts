// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { AdapterDefinition, EnrollStep } from '../adapter-loader'
import type { SshSession } from '../ssh'
import type { OpStep } from './op-runner'
import type { BatchResult } from '../daemon-client/batch-result'

// What the four printer ops are: the daemon-side work the app owns, wrapped around the device-side
// work the adapter owns. These rails drive each handler with a stub adapter and read back the step
// list the op runner was handed, so an adapter's lifecycle landing in the wrong place (or the app
// growing device knowledge of its own again) fails here rather than on somebody's printer.

const handlers = new Map<string, (...args: unknown[]) => unknown>()

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, listener: (...args: unknown[]) => unknown) => { handlers.set(channel, listener) } },
  app: { isPackaged: false },
}))

const stubSsh = { exec: vi.fn() } as unknown as SshSession
const capturedSteps: OpStep[][] = []

vi.mock('./op-runner', () => ({
  runSshOp: vi.fn(async (_win: unknown, _printerId: string, _credentials: unknown, buildSteps: (ssh: SshSession) => OpStep[]) => {
    capturedSteps.push(buildSteps(stubSsh))
  }),
}))
const stubRecord = { id: 'printer-1', adapter: 'stub-adapter' }
vi.mock('../printers', () => ({ updatePrinter: vi.fn(), removePrinter: vi.fn(), resolveLiveAddress: vi.fn().mockResolvedValue(''), loadPrinters: () => [stubRecord] }))
vi.mock('../daemon-client/status', () => ({ getManagedRecord: () => stubRecord, recordOrThrow: () => stubRecord }))
vi.mock('../daemon-client/client', () => ({ deactivateAll: vi.fn(), teardownDaemon: vi.fn(), recoverPackages: vi.fn() }))
vi.mock('../daemon-client/feeds/install-progress', () => ({ watchInstallProgress: vi.fn(async () => vi.fn()) }))
vi.mock('../store/restore-changed-files', () => ({ restoreChangedFiles: vi.fn(async () => []) }))
vi.mock('./daemon-ops', () => ({ runRepair: vi.fn(), runUpdateDaemon: vi.fn(), runUpdateJinni: vi.fn() }))
vi.mock('./reboot-wait', () => ({ waitForThePrinterToComeBack: vi.fn() }))
vi.mock('./daemon-log', () => ({ waitForDaemon: vi.fn() }))
vi.mock('../adapter-loader', () => ({ getAdapter: () => stubAdapter }))

function lifecycleStep(id: string): EnrollStep {
  return { id, label: id, detail: `detail for ${id}`, run: vi.fn().mockResolvedValue(undefined) }
}

const stubAdapter = {
  id: 'stub-adapter',
  defaults: { sshUser: 'pi', sshPort: 22, sshPasswordHint: 'raspberry', runtimeUser: 'pi' },
  lifecycle: {
    deactivate: [lifecycleStep('disable-services')],
    reactivate: [lifecycleStep('remove-marker'), lifecycleStep('enable-services'), lifecycleStep('start-daemon')],
    remove: [lifecycleStep('remove-system-files'), lifecycleStep('remove-workspace')],
    reboot: [lifecycleStep('power-cycle')],
  },
  readDaemonLog: vi.fn().mockResolvedValue(''),
} as unknown as AdapterDefinition

import { registerPrinterOperationHandlers } from './printer-ops'
import { recoverPackages } from '../daemon-client/client'
import { restoreChangedFiles } from '../store/restore-changed-files'
import { runSshOp } from './op-runner'
import { runRepair } from './daemon-ops'
import { ROOT_PASSWORD_LOGIN, KEY_LOGIN_WITH_SU } from '../printers/ssh-login.test.helpers'

const fakeWindow = {} as never
registerPrinterOperationHandlers(() => fakeWindow)

async function stepIdsOf(channel: string): Promise<string[]> {
  capturedSteps.length = 0
  await handlers.get(channel)?.({}, 'printer-1', '10.0.0.5', ROOT_PASSWORD_LOGIN)

  return (capturedSteps[0] ?? []).map((step) => step.id)
}

async function runStepsInOrder(steps: OpStep[]): Promise<void> {
  await steps.reduce((previous, step) => previous.then(() => step.run(vi.fn())), Promise.resolve())
}

describe('printer ops compose the adapter lifecycle', () => {
  beforeEach(() => { capturedSteps.length = 0 })

  it('stops the plugins first, then runs the adapter deactivate steps', async () => {
    expect(await stepIdsOf('printer:deactivate')).toEqual(['stop-plugins', 'disable-services'])
  })

  it('runs the adapter reactivate steps, then verifies and re-applies', async () => {
    expect(await stepIdsOf('printer:reactivate')).toEqual([
      'remove-marker', 'enable-services', 'start-daemon', 'verify-daemon', 're-apply-plugins',
    ])
  })

  it('tears the daemon down first, then runs the adapter removal steps', async () => {
    expect(await stepIdsOf('printer:uninstall')).toEqual(['teardown-daemon', 'remove-system-files', 'remove-workspace'])
  })

  it('lets the adapter ask for the power cycle and waits for the printer itself', async () => {
    expect(await stepIdsOf('printer:reboot')).toEqual(['power-cycle', 'wait-for-reconnect'])
  })
})

describe('an adapter step reached through an op', () => {
  it('keeps the adapter label and detail so the modal reads the same as during enrolment', async () => {
    await stepIdsOf('printer:reboot')
    const powerCycle = capturedSteps[0][0]

    expect(powerCycle.label).toBe('power-cycle')
    expect(powerCycle.detail).toBe('detail for power-cycle')
  })

  it('runs against the open session with the op runner progress threaded into the context', async () => {
    await stepIdsOf('printer:reboot')
    const progress = vi.fn()
    await capturedSteps[0][0].run(progress)
    const adapterStep = vi.mocked(stubAdapter.lifecycle.reboot[0].run)

    expect(adapterStep.mock.calls[0][0]).toBe(stubSsh)
    expect(adapterStep.mock.calls[0][1]).toMatchObject({ printerId: 'printer-1', ip: '10.0.0.5', runtimeUser: 'pi', onProgress: progress })
  })
})

describe('restarting the plugins', () => {
  it('answers which plugins the printer could not put back, after the changed files are back', async () => {
    const reapplied: BatchResult = {
      ok: false,
      results: [{ pluginId: 'example-camera', ok: false, skipped: false, reason: 'its service did not start', log: [], autoDeactivated: 'its service did not start', changedFiles: [] }],
    }
    vi.mocked(recoverPackages).mockResolvedValue(reapplied)
    vi.mocked(runSshOp).mockImplementationOnce((_win, _printerId, _credentials, buildSteps) => runStepsInOrder(buildSteps(stubSsh)))

    const answer = await handlers.get('printer:reactivate')?.({}, 'printer-1', '192.0.2.10', ROOT_PASSWORD_LOGIN)

    expect(answer).toEqual(reapplied)
    expect(vi.mocked(restoreChangedFiles).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(recoverPackages).mock.invocationCallOrder[0])
  })
})

describe('the login a printer operation uses', () => {
  it('opens the session with the whole login the renderer sent', async () => {
    await handlers.get('printer:deactivate')?.({}, 'printer-1', '192.0.2.10', KEY_LOGIN_WITH_SU)

    expect(runSshOp).toHaveBeenLastCalledWith(fakeWindow, 'printer-1', { ...KEY_LOGIN_WITH_SU, host: '192.0.2.10' }, expect.any(Function))
  })

  it('hands a repair the login and the force choice as they came', async () => {
    await handlers.get('printer:repair')?.({}, 'printer-1', '192.0.2.10', KEY_LOGIN_WITH_SU, true)

    expect(runRepair).toHaveBeenCalledWith(fakeWindow, 'printer-1', '192.0.2.10', KEY_LOGIN_WITH_SU, true)
  })
})
