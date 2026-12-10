// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ROOT_PASSWORD_LOGIN } from '../printers/ssh-login.test.helpers'
import { openedAdapterFixture } from './adapter-package.test.helpers'
import { AdapterRun } from './adapter-run'
import type { RunContext } from './adapter-run'
import { BROKEN_CLIENT_MARK, adapterServing, fakeSandboxes, fakeSessions, fakeStepBehaviours, resetAdapterRunFakes } from './adapter-run.test.helpers'
import { VERIFY_ENROLLED_STEP_ID } from './step-ids'

var keptRoot: string

vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }))
vi.mock('../adapter-sandbox', () => import('./adapter-run.test.helpers'))
vi.mock('../ssh', () => import('./adapter-run.test.helpers'))
vi.mock('../store/system-package', () => ({ openSystemPackage: () => Promise.reject(new Error('not in this test')) }))

const PRINTER = 'p-1733000000000'
const FIRST_IP = '192.168.1.40'
const CONTEXT: RunContext = { printerId: PRINTER, ip: FIRST_IP, daemonToken: 'token' }

beforeEach(() => {
  resetAdapterRunFakes()
  keptRoot = mkdtempSync(join(tmpdir(), 'b3d-run-'))
})

function openRun(adapter = openedAdapterFixture()): Promise<AdapterRun> {
  return AdapterRun.open(adapter, { ctx: CONTEXT, login: ROOT_PASSWORD_LOGIN }, keptRoot)
}

describe('a run reaches the printer as the app', () => {
  it('logs in with the printer login at the printer address', async () => {
    await openRun()

    expect(fakeSessions[0].options).toEqual({ ...ROOT_PASSWORD_LOGIN, host: FIRST_IP })
  })

  it('gives the sandbox no login, only a way to connect', async () => {
    await openRun()

    expect(Object.keys(fakeSandboxes[0].options).sort()).toEqual(['clientSource', 'connectPrinter', 'daemonPackage', 'onLog', 'onProgress', 'packageFiles', 'session'])
  })

  it('reconnects with the same login at the address the client asks for', async () => {
    await openRun()
    await fakeSandboxes[0].options.connectPrinter('192.168.1.77')

    expect(fakeSessions[1].options).toEqual({ ...ROOT_PASSWORD_LOGIN, host: '192.168.1.77' })
  })

  it('runs the client of the copy it opened', async () => {
    await openRun(openedAdapterFixture('acme-printer', '1.3.0'))

    expect(fakeSandboxes[0].options.clientSource).toBe('// client of acme-printer 1.3.0\n')
  })
})

describe('a run carries what a step learned to the next', () => {
  it('applies the patch a step returns', async () => {
    fakeStepBehaviours.set('preflight', async () => ({ patch: { overlayWasActive: true } }))
    const run = await openRun()
    await run.runStep('preflight')
    await run.runStep('verify')

    expect(fakeSandboxes[0].stepsRun[1].ctx.overlayWasActive).toBe(true)
    expect(run.context.overlayWasActive).toBe(true)
  })

  it('moves to the address the printer came back on', async () => {
    fakeStepBehaviours.set('preflight', async () => ({ ip: '192.168.1.77' }))
    const run = await openRun()
    await run.runStep('preflight')
    await run.runStep('verify')

    expect(fakeSandboxes[0].stepsRun[1].ctx.ip).toBe('192.168.1.77')
  })

  it('gives context meant for one step to that step alone', async () => {
    const run = await openRun()
    await run.runStep('preflight', undefined, { sendChangedFilesOnly: true })
    await run.runStep('verify')

    expect(fakeSandboxes[0].stepsRun.map((stepRun) => stepRun.ctx.sendChangedFilesOnly)).toEqual([true, undefined])
    expect(run.context.sendChangedFilesOnly).toBeUndefined()
  })

  it('keeps what the caller gave when a step returns nothing', async () => {
    const run = await openRun()
    await run.runStep('preflight')

    expect(run.context).toEqual({ ...CONTEXT, runtimeUser: 'lava' })
  })

  it('runs every step as the account the copy names', async () => {
    const adapter = openedAdapterFixture()
    const run = await openRun({ ...adapter, metadata: { ...adapter.metadata, defaults: { ...adapter.metadata.defaults, runtimeUser: 'pi' } } })
    await run.runStep('preflight')

    expect(fakeSandboxes[0].stepsRun[0].ctx.runtimeUser).toBe('pi')
  })
})

describe('a step reports to its own caller', () => {
  it('relays progress to the step that is running', async () => {
    fakeStepBehaviours.set('preflight', async (sandbox) => { sandbox.options.onProgress('Checking', 0.5) })
    const onProgress = vi.fn()
    const run = await openRun()
    await run.runStep('preflight', onProgress)

    expect(onProgress).toHaveBeenCalledWith('Checking', 0.5)
  })

  it('drops progress that arrives between steps', async () => {
    const onProgress = vi.fn()
    const run = await openRun()
    await run.runStep('preflight', onProgress)
    fakeSandboxes[0].options.onProgress('late', 1)

    expect(onProgress).not.toHaveBeenCalled()
  })

  it('returns only the log lines of that step', async () => {
    fakeStepBehaviours.set('preflight', async (sandbox) => { sandbox.options.onLog('info', 'first') })
    fakeStepBehaviours.set('verify', async (sandbox) => { sandbox.options.onLog('warn', 'second') })
    const run = await openRun()
    await run.runStep('preflight')

    expect((await run.runStep('verify')).logs).toEqual([{ level: 'warn', text: 'second' }])
  })
})

describe('a run keeps the copy that ran on the printer', () => {
  it('keeps the whole package once a step succeeds', async () => {
    const run = await openRun()
    await run.runStep('preflight')

    expect(readFileSync(join(keptRoot, PRINTER, 'acme-printer.b3')).toString()).toBe('archive of acme-printer 1.0.0')
  })

  it('keeps nothing when only a step that looks at the printer ran', async () => {
    const run = await openRun(adapterServing([VERIFY_ENROLLED_STEP_ID]))
    await run.runStep(VERIFY_ENROLLED_STEP_ID)

    expect(existsSync(join(keptRoot, PRINTER))).toBe(false)
  })

  it('keeps nothing when no step succeeded', async () => {
    fakeStepBehaviours.set('preflight', () => Promise.reject(new Error('no answer')))
    const run = await openRun()
    await expect(run.runStep('preflight')).rejects.toThrow('no answer')

    expect(existsSync(join(keptRoot, PRINTER))).toBe(false)
  })

  it('still finishes the step when the copy cannot be kept', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    writeFileSync(join(keptRoot, PRINTER), 'a file where the folder goes')
    const run = await openRun()

    try {
      await expect(run.runStep('preflight')).resolves.toMatchObject({ ip: FIRST_IP })
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('was not kept'))
    } finally {
      warn.mockRestore()
    }
  })
})

describe('a run opens and closes its sandbox', () => {
  it('closes the session when the client does not start', async () => {
    await expect(openRun({ ...openedAdapterFixture(), clientSource: BROKEN_CLIENT_MARK })).rejects.toThrow('did not start')

    expect(fakeSessions[0].closed).toBe(true)
  })

  it('reopens on a fresh sandbox at the address the printer is on now', async () => {
    fakeStepBehaviours.set('preflight', async () => ({ ip: '192.168.1.77' }))
    const run = await openRun()
    await run.runStep('preflight')
    await run.reopen()

    expect(fakeSandboxes[0].closed).toBe(true)
    expect(fakeSessions[1].options.host).toBe('192.168.1.77')
  })

  it('reopens where the printer came back when the step broke after it moved', async () => {
    fakeStepBehaviours.set('preflight', async (sandbox) => {
      sandbox.printerIp = '192.168.1.77'
      throw new Error('Connection closed')
    })
    const run = await openRun()
    await expect(run.runStep('preflight')).rejects.toThrow('Connection closed')
    await run.reopen()

    expect(fakeSessions[1].options.host).toBe('192.168.1.77')
    expect(run.context.ip).toBe('192.168.1.77')
  })

  it('refuses a step once closed', async () => {
    const run = await openRun()
    run.close()

    await expect(run.runStep('preflight')).rejects.toThrow('The acme-printer adapter run is closed')
  })
})

describe('what a run tells about its steps', () => {
  it('knows the steps its client serves', async () => {
    const run = await openRun()

    expect(run.hasStep('power-cycle')).toBe(true)
    expect(run.hasStep('verify-enrolled')).toBe(false)
  })

  it('reads a step label and detail from the proved description', async () => {
    const run = await openRun()

    expect(run.stepInfo('verify')).toEqual({ id: 'verify', label: 'Label verify', detail: 'Detail verify' })
    expect(() => run.stepInfo('nope')).toThrow('The acme-printer adapter has no step nope')
  })
})

describe('the app works on the printer beside a run', () => {
  it('uses a session of its own at the current address and closes it', async () => {
    const run = await openRun()
    const host = await run.withAppSession(async (session) => session.host)

    expect(host).toBe(FIRST_IP)
    expect(fakeSessions[1].closed).toBe(true)
    expect(fakeSessions[0].closed).toBe(false)
  })

  it('closes its session when the work fails', async () => {
    const run = await openRun()
    await expect(run.withAppSession(() => Promise.reject(new Error('refused')))).rejects.toThrow('refused')

    expect(fakeSessions[1].closed).toBe(true)
  })
})
