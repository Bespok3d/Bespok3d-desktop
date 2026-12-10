// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openExistingAdapter } from '../adapters'
import { adapterServing, fakeSandboxes, fakeSessions, fakeStepBehaviours, resetAdapterRunFakes, stepIdsRun } from '../adapters/adapter-run.test.helpers'
import { openFakeRun } from '../adapters/fake-run.test.helpers'
import { VERIFY_ENROLLED_STEP_ID } from '../adapters/step-ids'
import { loadPrinters, updatePrinter } from '../printers'
import type { PrinterRecord } from '../printers'
import { checkWriteLayer, writeLayerStep } from './write-layer'

const hoisted = vi.hoisted(() => ({ userDataDir: '' }))

vi.mock('electron', () => ({ app: { getPath: () => hoisted.userDataDir } }))
vi.mock('../adapter-sandbox', () => import('../adapters/adapter-run.test.helpers'))
vi.mock('../ssh', () => import('../adapters/adapter-run.test.helpers'))
vi.mock('../store/system-package', () => ({ openSystemPackage: () => Promise.reject(new Error('not in this test')) }))
vi.mock('../adapters', () => ({ openExistingAdapter: vi.fn() }))
vi.mock('../printers', () => ({ loadPrinters: vi.fn(), updatePrinter: vi.fn() }))

const ENROLLED_PRINTER = { id: 'printer-1', adapter: 'acme-printer', ip: '192.0.2.5', enrollmentLog: { steps: [] } } as unknown as PrinterRecord

beforeEach(() => {
  vi.clearAllMocks()
  resetAdapterRunFakes()
  hoisted.userDataDir = mkdtempSync(join(tmpdir(), 'b3d-write-layer-'))
  vi.mocked(loadPrinters).mockReturnValue([ENROLLED_PRINTER])
  vi.mocked(openExistingAdapter).mockResolvedValue(adapterServing([VERIFY_ENROLLED_STEP_ID]))
})

function setupGoneWith(reason: Error): void {
  fakeStepBehaviours.set(VERIFY_ENROLLED_STEP_ID, () => Promise.reject(reason))
}

describe('the write-layer step of a repair', () => {
  it('asks the adapter whether the setup is in place', async () => {
    const run = await openFakeRun([VERIFY_ENROLLED_STEP_ID])
    await writeLayerStep(run).run(() => {})

    expect(stepIdsRun()).toEqual([VERIFY_ENROLLED_STEP_ID])
  })

  it('fails with the adapter reason when the setup is gone', async () => {
    setupGoneWith(new Error('The write layer was reset by a firmware update'))
    const run = await openFakeRun([VERIFY_ENROLLED_STEP_ID])

    await expect(writeLayerStep(run).run(() => {})).rejects.toThrow('The write layer was reset by a firmware update')
  })

  it('passes when the adapter serves no write-layer check', async () => {
    resetAdapterRunFakes()
    const run = await openFakeRun([])
    await writeLayerStep(run).run(() => {})

    expect(stepIdsRun()).toEqual([])
  })
})

describe('checkWriteLayer (repair vs recover)', () => {
  it('answers true when the adapter finds the setup in place', async () => {
    expect(await checkWriteLayer('printer-1')).toBe(true)
  })

  // The verdict is a live measurement of the printer, not a property of it: a printer can be reflashed
  // while the app is closed, and a saved "the write layer is fine" came back at the next start as if it
  // had just been taken, so Repair was offered forever on a printer only full recovery can rebuild.
  it('answers false when the adapter refuses, without saving it on the record', async () => {
    setupGoneWith(new Error('The write layer was reset by a firmware update'))

    expect(await checkWriteLayer('printer-1')).toBe(false)
    expect(updatePrinter).not.toHaveBeenCalled()
    expect(fakeSandboxes[0].closed).toBe(true)
  })

  it('logs in with the adapter default login at the printer address', async () => {
    await checkWriteLayer('printer-1')

    expect(fakeSessions[0].options).toEqual({ user: 'root', password: 'acme', port: 22, host: '192.0.2.5' })
  })

  it('closes the run it opened', async () => {
    await checkWriteLayer('printer-1')

    expect(fakeSandboxes[0].closed).toBe(true)
  })

  // The staging app was granted access to a printer another install enrolled: credentials, no
  // enrollment log. After an OTA it must still learn whether the write layer was reset.
  it('asks for a printer this app was granted access to, with no enrollment of its own', async () => {
    vi.mocked(loadPrinters).mockReturnValue([{ id: 'printer-1', adapter: 'acme-printer', ip: '192.0.2.5', daemonToken: 'T', daemonCert: 'C' } as unknown as PrinterRecord])

    expect(await checkWriteLayer('printer-1')).toBe(true)
  })
})

describe('checkWriteLayer when it cannot tell', () => {
  it('answers null when the link to the printer breaks, which says nothing about the setup', async () => {
    setupGoneWith(Object.assign(new Error('Connection closed'), { code: 'ECONNRESET' }))

    expect(await checkWriteLayer('printer-1')).toBeNull()
    expect(fakeSandboxes.every((sandbox) => sandbox.closed)).toBe(true)
  })

  // A step failure crosses the sandbox as text, so an SSH drop arrives with its code only in the message.
  it('answers null when a call inside the check lost the link', async () => {
    setupGoneWith(new Error('read ECONNRESET'))

    expect(await checkWriteLayer('printer-1')).toBeNull()
  })

  it('answers null when a call inside the check ran out of time', async () => {
    setupGoneWith(new Error('printer.exec timed out after 600 s'))

    expect(await checkWriteLayer('printer-1')).toBeNull()
  })

  it('answers null when the adapter cannot tell', async () => {
    resetAdapterRunFakes()
    vi.mocked(openExistingAdapter).mockResolvedValue(adapterServing([]))

    expect(await checkWriteLayer('printer-1')).toBeNull()
    expect(stepIdsRun()).toEqual([])
    expect(fakeSandboxes[0].closed).toBe(true)
  })

  it('answers null when the adapter is not on this computer', async () => {
    vi.mocked(openExistingAdapter).mockRejectedValue(new Error('No adapter acme-printer on this computer'))

    expect(await checkWriteLayer('printer-1')).toBeNull()
  })

  it('answers null for a custom-credential printer without asking', async () => {
    vi.mocked(loadPrinters).mockReturnValue([{ ...ENROLLED_PRINTER, customSshCredentials: true }])

    expect(await checkWriteLayer('printer-1')).toBeNull()
    expect(openExistingAdapter).not.toHaveBeenCalled()
  })

  it('answers null for a never-enrolled printer without asking', async () => {
    vi.mocked(loadPrinters).mockReturnValue([{ id: 'printer-1', adapter: 'acme-printer', ip: '192.0.2.5' } as unknown as PrinterRecord])

    expect(await checkWriteLayer('printer-1')).toBeNull()
    expect(openExistingAdapter).not.toHaveBeenCalled()
  })
})
