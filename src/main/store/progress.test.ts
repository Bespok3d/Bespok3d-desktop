// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import { sendAppStep, sendPhaseStep } from './progress'

function fakeWindow(): { win: BrowserWindow; send: ReturnType<typeof vi.fn> } {
  const send = vi.fn()

  return { win: { isDestroyed: () => false, webContents: { send } } as unknown as BrowserWindow, send }
}

// The step line is worded by the window in the user's language, so main sends what happened and never
// an English sentence.
describe('the live install step line', () => {
  it('sends an app step as its key and values', () => {
    const { win, send } = fakeWindow()
    sendAppStep(win, 'printer-1', 'camera', 'installing_dependency', { dependency: 'rfid-ntag' })

    expect(send).toHaveBeenCalledWith('store:plugin:progress', {
      printerId: 'printer-1', pluginId: 'camera', step: { kind: 'app', key: 'installing_dependency', values: { dependency: 'rfid-ntag' } },
    })
  })

  it('sends an app step with no values as its key alone', () => {
    const { win, send } = fakeWindow()
    sendAppStep(win, 'printer-1', 'camera', 'sending')

    expect(send.mock.calls[0][1].step).toStrictEqual({ kind: 'app', key: 'sending' })
  })

  it('sends nothing to a window that was closed, so the work on the printer goes on', () => {
    const send = vi.fn()
    const closed = { isDestroyed: () => true, webContents: { send } } as unknown as BrowserWindow

    expect(() => sendAppStep(closed, 'printer-1', 'camera', 'refreshing')).not.toThrow()
    expect(send).not.toHaveBeenCalled()
  })

  it('sends a printer phase by its id', () => {
    const { win, send } = fakeWindow()
    sendPhaseStep(win, 'printer-1', 'camera', { id: 'symlinks', label: 'Symlinks', ok: true, items: [] })

    expect(send).toHaveBeenCalledWith('store:plugin:progress', {
      printerId: 'printer-1', pluginId: 'camera', step: { kind: 'phase', phaseId: 'symlinks', phaseLabel: 'Symlinks', ok: true },
    })
  })
})
