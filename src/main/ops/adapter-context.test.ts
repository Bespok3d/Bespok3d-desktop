// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { BrowserWindow } from 'electron'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openChosenAdapter } from '../adapters'
import { adapterServing, fakeSandboxes, fakeStepBehaviours, resetAdapterRunFakes } from '../adapters/adapter-run.test.helpers'
import { openFakeRun } from '../adapters/fake-run.test.helpers'
import type { PrinterRecord } from '../printers'
import { ROOT_PASSWORD_LOGIN } from '../printers/ssh-login.test.helpers'
import { adapterOpStep, adapterOpSteps, openOpRun, opRunTarget, runAdapterOp } from './adapter-context'
import { cancelWasRequested, requestCancel } from './cancel-requests'

const hoisted = vi.hoisted(() => ({ userDataDir: '' }))

vi.mock('electron', () => ({ app: { getPath: () => hoisted.userDataDir } }))
vi.mock('../adapter-sandbox', () => import('../adapters/adapter-run.test.helpers'))
vi.mock('../ssh', () => import('../adapters/adapter-run.test.helpers'))
vi.mock('../store/system-package', () => ({ openSystemPackage: () => Promise.reject(new Error('not in this test')) }))
vi.mock('../adapters', () => ({ openChosenAdapter: vi.fn() }))

const ENROLLED_PRINTER = { id: 'printer-1', adapter: 'acme-printer', daemonToken: 'token-1', daemonCert: 'cert-1' } as unknown as PrinterRecord
const silentWindow = { webContents: { send: vi.fn() } } as unknown as BrowserWindow

beforeEach(() => {
  vi.clearAllMocks()
  resetAdapterRunFakes()
  hoisted.userDataDir = mkdtempSync(join(tmpdir(), 'b3d-adapter-context-'))
  vi.mocked(openChosenAdapter).mockResolvedValue(adapterServing([]))
})

describe('the context an op hands the adapter', () => {
  it('carries the daemon secrets of the printer record', () => {
    const target = opRunTarget('printer-1', '10.0.0.5', ROOT_PASSWORD_LOGIN, ENROLLED_PRINTER)

    expect(target.ctx).toEqual({ printerId: 'printer-1', ip: '10.0.0.5', daemonToken: 'token-1', daemonCert: 'cert-1' })
    expect(target.login).toBe(ROOT_PASSWORD_LOGIN)
  })

  it('has no daemon secrets for a printer with no record', () => {
    const target = opRunTarget('printer-1', '10.0.0.5', ROOT_PASSWORD_LOGIN)

    expect(target.ctx).toEqual({ printerId: 'printer-1', ip: '10.0.0.5', daemonToken: undefined, daemonCert: undefined })
  })

  it('opens the chosen copy of the adapter', async () => {
    const run = await openOpRun('acme-printer', opRunTarget('printer-1', '10.0.0.5', ROOT_PASSWORD_LOGIN))

    expect(openChosenAdapter).toHaveBeenCalledWith('acme-printer')
    expect(run.adapter.id).toBe('acme-printer')
    run.close()
  })
})

describe('an adapter step as an op step', () => {
  it('takes its label and detail from the adapter', async () => {
    const run = await openFakeRun([])
    const steps = adapterOpSteps(run, ['preflight', 'verify'])
    run.close()

    expect(steps.map(({ id, label, detail }) => ({ id, label, detail }))).toEqual([
      { id: 'preflight', label: 'Label preflight', detail: 'Detail preflight' },
      { id: 'verify', label: 'Label verify', detail: 'Detail verify' },
    ])
  })

  it('hands its own context to that one step only', async () => {
    const run = await openFakeRun([])
    await adapterOpStep(run, 'preflight', { sendChangedFilesOnly: true }).run(() => {})
    await adapterOpStep(run, 'verify').run(() => {})
    run.close()

    expect(fakeSandboxes[0].stepsRun.map(({ stepId, ctx }) => [stepId, ctx.sendChangedFilesOnly])).toEqual([
      ['preflight', true],
      ['verify', undefined],
    ])
  })
})

describe('running an adapter op', () => {
  it('closes the run once the steps are done', async () => {
    const run = await openFakeRun([])
    await runAdapterOp(silentWindow, 'printer-1', run, adapterOpSteps(run, ['preflight']))

    expect(fakeSandboxes[0].closed).toBe(true)
  })

  it('closes the run when a step fails, and passes the reason on', async () => {
    fakeStepBehaviours.set('preflight', () => Promise.reject(new Error('Adapter refused: no room')))
    const run = await openFakeRun([])

    await expect(runAdapterOp(silentWindow, 'printer-1', run, adapterOpSteps(run, ['preflight']))).rejects.toThrow('Adapter refused: no room')
    expect(fakeSandboxes[0].closed).toBe(true)
  })
})

describe('a cancel around the opening of an op', () => {
  it('forgets the cancel the last op left', async () => {
    requestCancel('printer-1')
    const run = await openOpRun('acme-printer', opRunTarget('printer-1', '10.0.0.5', ROOT_PASSWORD_LOGIN))

    expect(cancelWasRequested('printer-1')).toBe(false)
    run.close()
  })

  it('stops the op when the user cancelled while the adapter was fetched', async () => {
    vi.mocked(openChosenAdapter).mockImplementation(async () => {
      requestCancel('printer-1')

      return adapterServing([])
    })
    const run = await openOpRun('acme-printer', opRunTarget('printer-1', '10.0.0.5', ROOT_PASSWORD_LOGIN))

    await expect(runAdapterOp(silentWindow, 'printer-1', run, adapterOpSteps(run, ['preflight']))).rejects.toThrow('cancelled')
    expect(fakeSandboxes[0].stepsRun).toEqual([])
  })
})
