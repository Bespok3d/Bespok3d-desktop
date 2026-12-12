// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { BrowserWindow } from 'electron'
import type { AdapterStepContext } from '@bespok3d/contract/adapter-sdk'

const hoisted = vi.hoisted(() => ({ userDataDir: '' }))

vi.mock('electron', () => ({ app: { getPath: () => hoisted.userDataDir } }))
vi.mock('../adapter-sandbox', () => import('../adapters/adapter-run.test.helpers'))
vi.mock('../ssh', () => import('../adapters/adapter-run.test.helpers'))
vi.mock('../adapters', () => ({ openUsersAdapter: vi.fn(), openExistingAdapter: vi.fn() }))
vi.mock('../printers', () => ({ updatePrinter: vi.fn(), loadPrinters: vi.fn(() => []), checkDaemon: vi.fn(async () => true) }))
vi.mock('../daemon-client/status', () => ({ recordOrThrow: vi.fn(() => ({ id: 'printer-1', adapter: 'acme-printer' })), verifyDaemonVersion: vi.fn() }))
vi.mock('../daemon-client/expected-version', () => ({ expectedDaemonVersion: () => '0.14.0' }))
vi.mock('../store/system-package', () => ({ openSystemPackage: vi.fn(async () => ({ version: '0.14.0' })) }))
vi.mock('../daemon-client/client', () => ({ wireSetupAfterDaemonMove: vi.fn() }))
vi.mock('../compat', async () => ({
  assertNotADaemonDowngrade: vi.fn(),
  assertPairLandedTogether: vi.fn(),
  assertPrinterNotPrinting: vi.fn(),
  reportedDaemonVersion: vi.fn(async () => null),
  keepingNewerInstalledDaemon: (await vi.importActual<typeof import('../compat/installed-daemon')>('../compat/installed-daemon')).keepingNewerInstalledDaemon,
}))

import { runRepair, runUpdateDaemon, runUpdateJinni } from './daemon-ops'
import { wireSetupAfterDaemonMove } from '../daemon-client/client'
import { openUsersAdapter } from '../adapters'
import { openedAdapterFixture } from '../adapters/adapter-package.test.helpers'
import { adapterServing, fakeSandboxes, fakeSessions, fakeStepBehaviours, resetAdapterRunFakes, stepIdsRun } from '../adapters/adapter-run.test.helpers'
import { printerFileSays } from '../adapters/fake-run.test.helpers'
import { BOOT_SCRIPT_DEPLOY_STEP_ID, DAEMON_DEPLOY_STEP_ID, DAEMON_START_STEP_ID, DIAGNOSE_DAEMON_STEP_ID, JINNI_DEPLOY_STEP_ID, VERIFY_ENROLLED_STEP_ID } from '../adapters/step-ids'
import { updatePrinter } from '../printers'
import { reportedDaemonVersion, assertPairLandedTogether } from '../compat'
import { ROOT_PASSWORD_LOGIN, KEY_LOGIN_WITH_SU } from '../printers/ssh-login.test.helpers'
import type { PrinterRecord } from '../printers'

const DAEMON_VERSION_FILE = '/opt/acme/b3d/var/lib/daemon/version.py'
const REPAIRING_WINDOW = { webContents: { send: vi.fn() } } as unknown as BrowserWindow
const EVERY_OP_STEP = [DAEMON_DEPLOY_STEP_ID, DAEMON_START_STEP_ID, JINNI_DEPLOY_STEP_ID, BOOT_SCRIPT_DEPLOY_STEP_ID, VERIFY_ENROLLED_STEP_ID, DIAGNOSE_DAEMON_STEP_ID]

beforeEach(() => {
  vi.clearAllMocks()
  resetAdapterRunFakes()
  hoisted.userDataDir = mkdtempSync(join(tmpdir(), 'b3d-daemon-ops-'))
  vi.mocked(openUsersAdapter).mockResolvedValue(adapterServing(EVERY_OP_STEP))
})

function printerHasDaemonOnDisk(installedVersion: string): void {
  printerFileSays(DAEMON_VERSION_FILE, `DAEMON_VERSION = "${installedVersion}"\n`)
}

function ctxOfStep(stepId: string): AdapterStepContext | undefined {
  return fakeSandboxes.flatMap((sandbox) => sandbox.stepsRun).find((stepRun) => stepRun.stepId === stepId)?.ctx
}

function ran(stepId: string): boolean {
  return stepIdsRun().includes(stepId)
}

function ranBefore(firstStepId: string, laterStepId: string): boolean {
  const firstIndex = stepIdsRun().indexOf(firstStepId)

  return firstIndex >= 0 && firstIndex < stepIdsRun().indexOf(laterStepId)
}

function repairOn(installedVersion: string, forced = false): Promise<void> {
  printerHasDaemonOnDisk(installedVersion)

  return runRepair(REPAIRING_WINDOW, 'printer-1', '192.0.2.10', ROOT_PASSWORD_LOGIN, forced)
}

describe('a daemon repair', () => {
  it('keeps a newer daemon the printer has on its disk, though that daemon is not running', async () => {
    await repairOn('0.14.1')

    expect(ran(DAEMON_DEPLOY_STEP_ID)).toBe(false)
  })

  it('records the newer daemon it kept, not the one this app ships', async () => {
    vi.mocked(reportedDaemonVersion).mockResolvedValueOnce('0.14.1')

    await repairOn('0.14.1')

    expect(ran(DAEMON_DEPLOY_STEP_ID)).toBe(false)
    expect(updatePrinter).toHaveBeenCalledWith('printer-1', expect.objectContaining({ daemonVersion: '0.14.1' }))
  })

  it('puts this app\'s daemon over a newer one when the owner forced it', async () => {
    await repairOn('0.14.1', true)

    expect(ran(DAEMON_DEPLOY_STEP_ID)).toBe(true)
  })

  it('sends only the daemon files whose checksum differs from the printer\'s, for that step alone', async () => {
    await repairOn('0.13.9')

    expect(ctxOfStep(DAEMON_DEPLOY_STEP_ID)?.sendChangedFilesOnly).toBe(true)
    expect(ctxOfStep(DAEMON_START_STEP_ID)?.sendChangedFilesOnly).toBeUndefined()
  })

  it('reads the daemon on the disk under the bespok3d folder the adapter names', async () => {
    await repairOn('0.13.9')

    expect(fakeSessions.flatMap((session) => session.commands)).toContainEqual(expect.stringContaining(`'${DAEMON_VERSION_FILE}'`))
  })

  it('stops before moving anything when the adapter finds the printer setup gone', async () => {
    fakeStepBehaviours.set(VERIFY_ENROLLED_STEP_ID, () => Promise.reject(new Error('The write layer was reset by a firmware update')))

    await expect(repairOn('0.13.9')).rejects.toThrow('The write layer was reset by a firmware update')
    expect(ran(DAEMON_DEPLOY_STEP_ID)).toBe(false)
  })
})

function progressHintsOf(stepId: string): string[] {
  return vi.mocked(REPAIRING_WINDOW.webContents.send).mock.calls
    .map(([, event]) => event as { stepId: string; hint?: string })
    .filter((event) => event.stepId === stepId && event.hint !== undefined)
    .map((event) => event.hint as string)
}

describe('the diagnosis a daemon repair shows', () => {
  it('is the diagnosis line the adapter logged', async () => {
    fakeStepBehaviours.set(DIAGNOSE_DAEMON_STEP_ID, async (sandbox) => { sandbox.options.onLog('info', 'Diagnosis: the boot entry is missing ') })

    await repairOn('0.13.9')

    expect(progressHintsOf('diagnose')).toEqual(['the boot entry is missing'])
  })

  it('says so when the adapter offers no diagnosis', async () => {
    resetAdapterRunFakes()
    vi.mocked(openUsersAdapter).mockResolvedValue(adapterServing(EVERY_OP_STEP.filter((stepId) => stepId !== DIAGNOSE_DAEMON_STEP_ID)))

    await repairOn('0.13.9')

    expect(progressHintsOf('diagnose')).toEqual(['no diagnosis available for this adapter'])
  })

  it('says the adapter found nothing when its diagnosis logged no finding', async () => {
    fakeStepBehaviours.set(DIAGNOSE_DAEMON_STEP_ID, async (sandbox) => { sandbox.options.onLog('info', 'checked the boot entry') })

    await repairOn('0.13.9')

    expect(progressHintsOf('diagnose')).toEqual(['the adapter found nothing wrong to report'])
  })
})

describe('the login a daemon repair uses', () => {
  it('opens the session with the whole login the owner gave', async () => {
    printerHasDaemonOnDisk('0.13.9')

    await runRepair(REPAIRING_WINDOW, 'printer-1', '192.0.2.10', KEY_LOGIN_WITH_SU)

    expect(fakeSessions[0].options).toStrictEqual({ ...KEY_LOGIN_WITH_SU, host: '192.0.2.10' })
  })

  it('gives the adapter no login secret', async () => {
    printerHasDaemonOnDisk('0.13.9')

    await runRepair(REPAIRING_WINDOW, 'printer-1', '192.0.2.10', KEY_LOGIN_WITH_SU)

    expect(JSON.stringify(ctxOfStep(DAEMON_DEPLOY_STEP_ID))).not.toMatch(/key-passphrase|root-password|id_ed25519/)
  })

  it('closes the adapter sandbox once the repair is over', async () => {
    await repairOn('0.13.9')

    expect(fakeSandboxes.length).toBeGreaterThan(0)
    expect(fakeSandboxes.every((sandbox) => sandbox.closed)).toBe(true)
  })
})

describe('the startup script after a daemon move', () => {
  it('is put back from the daemon a repair left on the printer', async () => {
    await repairOn('0.13.9')

    expect(ranBefore(DAEMON_DEPLOY_STEP_ID, BOOT_SCRIPT_DEPLOY_STEP_ID)).toBe(true)
  })

  it('is put back from the newer daemon a repair kept', async () => {
    await repairOn('0.14.1')

    expect(ran(BOOT_SCRIPT_DEPLOY_STEP_ID)).toBe(true)
  })

  it('is put back from the daemon an update just sent', async () => {
    await runUpdateDaemon(REPAIRING_WINDOW, 'printer-1', '192.0.2.10', ROOT_PASSWORD_LOGIN)

    expect(ranBefore(DAEMON_DEPLOY_STEP_ID, BOOT_SCRIPT_DEPLOY_STEP_ID)).toBe(true)
  })
})

function calledBefore(first: ReturnType<typeof vi.fn>, second: ReturnType<typeof vi.fn>): boolean {
  return first.mock.invocationCallOrder[0] < second.mock.invocationCallOrder[0]
}

const EVERY_DAEMON_MOVE: Array<[string, () => Promise<void>]> = [
  ['daemon update', () => runUpdateDaemon(REPAIRING_WINDOW, 'printer-1', '192.0.2.10', ROOT_PASSWORD_LOGIN)],
  ['jinni update', () => runUpdateJinni(REPAIRING_WINDOW, 'printer-1', '192.0.2.10', ROOT_PASSWORD_LOGIN)],
  ['daemon repair', () => repairOn('0.13.9')],
]

const OLD_JINNI_FINGERPRINT = 'ab'.repeat(32)
const DAEMON_FINGERPRINT = 'ef'.repeat(32)
const PRINTER_WITH_OLD_JINNI = {
  id: 'printer-1', jinniVersion: '0.3.9', machineryFingerprints: { 'bespok3d-jinni-acme': OLD_JINNI_FINGERPRINT, 'bespok3d-daemon': DAEMON_FINGERPRINT },
} as unknown as PrinterRecord

// What the last save wrote over a printer record, whether the op passed the fields or a patch of them.
function savedOver(current: PrinterRecord): Partial<PrinterRecord> {
  const patch = vi.mocked(updatePrinter).mock.calls.at(-1)?.[1]

  return typeof patch === 'function' ? patch(current) : patch ?? {}
}

describe('the printer setup after a daemon or jinni move', () => {
  it.each(EVERY_DAEMON_MOVE)('a %s wires the settings files the new daemon or jinni checks, so no banner asks for it', async (_move, moveDaemon) => {
    await moveDaemon()

    expect(wireSetupAfterDaemonMove).toHaveBeenCalledOnce()
    expect(wireSetupAfterDaemonMove).toHaveBeenCalledWith(expect.objectContaining({ id: 'printer-1' }))
    expect(calledBefore(vi.mocked(assertPairLandedTogether), vi.mocked(updatePrinter))).toBe(true)
    expect(calledBefore(vi.mocked(updatePrinter), vi.mocked(wireSetupAfterDaemonMove))).toBe(true)
  })

  it.each(EVERY_DAEMON_MOVE)('a %s saves and wires nothing through a pair that does not fit', async (_move, moveDaemon) => {
    vi.mocked(assertPairLandedTogether).mockRejectedValueOnce(new Error('pair does not fit'))

    await expect(moveDaemon()).rejects.toThrow('pair does not fit')
    expect(updatePrinter).not.toHaveBeenCalled()
    expect(wireSetupAfterDaemonMove).not.toHaveBeenCalled()
  })

  // The wiring is a step on screen, so a failure shows as that step failed, while the move that landed
  // stays saved.
  it.each(EVERY_DAEMON_MOVE)('a %s keeps the move it saved when the wiring fails', async (_move, moveDaemon) => {
    vi.mocked(wireSetupAfterDaemonMove).mockRejectedValueOnce(new Error('connection reset'))

    await expect(moveDaemon()).rejects.toThrow('connection reset')
    expect(savedOver(PRINTER_WITH_OLD_JINNI)).toEqual(expect.objectContaining({ status: 'managed' }))
  })
})

// Without the fingerprint of the jinni that landed, the record pairs the new jinni with the old copy's
// fingerprint, and the "update jinni" banner comes back until the next capabilities ping.
describe('the jinni a daemon or jinni update saves', () => {
  it.each(EVERY_DAEMON_MOVE.slice(0, 2))('a %s records the jinni of the adapter package that landed it', async (_move, moveDaemon) => {
    await moveDaemon()

    expect(savedOver(PRINTER_WITH_OLD_JINNI)).toEqual(expect.objectContaining({
      jinniVersion: '0.4.0', machineryFingerprints: { 'bespok3d-jinni-acme': openedAdapterFixture().fingerprint, 'bespok3d-daemon': DAEMON_FINGERPRINT },
    }))
  })

  it('a jinni update sends only the jinni files that changed', async () => {
    await runUpdateJinni(REPAIRING_WINDOW, 'printer-1', '192.0.2.10', ROOT_PASSWORD_LOGIN)

    expect(ctxOfStep(JINNI_DEPLOY_STEP_ID)?.sendChangedFilesOnly).toBe(true)
    expect(ran(DAEMON_DEPLOY_STEP_ID)).toBe(false)
  })
})
