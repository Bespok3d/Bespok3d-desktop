// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi } from 'vitest'
import type { BrowserWindow } from 'electron'

import { execOpSteps } from './op-runner'
import type { OpStep } from './op-runner'
import { requestCancel } from './cancel-requests'

function fakeWindow() {
  const send = vi.fn()

  return { win: { webContents: { send } } as unknown as BrowserWindow, send }
}

function step(id: string, run: OpStep['run']): OpStep {
  return { id, label: id, detail: `detail ${id}`, run }
}

// How far into its step each hint said it was, in the order the renderer received them.
function hintedFractions(send: ReturnType<typeof fakeWindow>['send']): (number | undefined)[] {
  return send.mock.calls
    .map((call) => call[1] as { hint?: string; stepFraction?: number })
    .filter((event) => event.hint !== undefined)
    .map((event) => event.stepFraction)
}

describe('execOpSteps', () => {
  it('runs every step in order and emits a done event per step', async () => {
    const order: string[] = []
    const { win, send } = fakeWindow()
    await execOpSteps(win, 'p1', [
      step('one', async () => { order.push('one') }),
      step('two', async () => { order.push('two') }),
    ])
    expect(order).toEqual(['one', 'two'])
    const doneEvents = send.mock.calls.filter((call) => (call[1] as { status: string }).status === 'done')
    expect(doneEvents).toHaveLength(2)
  })

  // The step's own reason has to survive the throw. A step refuses for a reason the user can act on
  // ("run full recovery to rebuild it"); a generic sentence in its place left them a dead end.
  it('stops at the first failing step, emits a failed event with the error, and throws the step reason', async () => {
    const order: string[] = []
    const { win, send } = fakeWindow()
    await expect(execOpSteps(win, 'p1', [
      step('one', async () => { order.push('one') }),
      step('boom', async () => { throw new Error('kaboom') }),
      step('three', async () => { order.push('three') }),
    ])).rejects.toThrow('kaboom')
    expect(order).toEqual(['one'])
    const failed = send.mock.calls.find((call) => (call[1] as { status: string }).status === 'failed')
    expect((failed?.[1] as { error: string }).error).toContain('kaboom')
  })

  it('forwards a step progress hint as a running event', async () => {
    const { win, send } = fakeWindow()
    await execOpSteps(win, 'p1', [step('one', async (progress) => progress('halfway'))])
    const hinted = send.mock.calls.find((call) => (call[1] as { hint?: string }).hint === 'halfway')
    expect(hinted).toBeDefined()
  })

  it('carries the last measured progress forward, so an unmeasured hint never drops the bar back', async () => {
    const { win, send } = fakeWindow()
    await execOpSteps(win, 'p1', [step('one', async (progress) => {
      progress('uploading 60/60', 0.75)
      progress('installing dependencies…')
    })])
    expect(hintedFractions(send)).toEqual([0.75, 0.75])
  })
})

describe('cancelling an operation', () => {
  it('stops before the next step and tells the renderer, instead of running the rest', async () => {
    const { win, send } = fakeWindow()
    const ran: string[] = []
    const steps = [
      step('unlock-overlay', async () => { ran.push('unlock-overlay'); requestCancel('printer-1') }),
      step('deploy-daemon', async () => { ran.push('deploy-daemon') }),
    ]

    await expect(execOpSteps(win, 'printer-1', steps)).rejects.toThrow('cancelled')

    expect(ran).toEqual(['unlock-overlay'])
    const statuses = send.mock.calls.map((call) => (call[1] as { status: string; stepId: string }))
    expect(statuses.at(-1)).toMatchObject({ status: 'cancelled', stepId: 'deploy-daemon' })
  })

  it('forgets the cancel once the operation is over, so the next one runs', async () => {
    const { win } = fakeWindow()
    await execOpSteps(win, 'printer-1', [step('unlock-overlay', async () => { requestCancel('printer-1') })])

    const ran: string[] = []
    await execOpSteps(win, 'printer-1', [step('deploy-daemon', async () => { ran.push('deploy-daemon') })])

    expect(ran).toEqual(['deploy-daemon'])
  })

  it('does not let a cancelled op reach the caller record write that says it worked', async () => {
    const { win } = fakeWindow()
    const recorded: string[] = []

    async function deactivateLikeCaller(): Promise<void> {
      await execOpSteps(win, 'printer-1', [
        step('stop-plugins', async () => { requestCancel('printer-1') }),
        step('remove-boot-hook', async () => {}),
      ])
      recorded.push('deactivated')
    }

    await expect(deactivateLikeCaller()).rejects.toThrow('cancelled')
    expect(recorded).toEqual([])
  })
})
