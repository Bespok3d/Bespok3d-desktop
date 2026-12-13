// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { act } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makePrinter } from '../../test/fixtures'
import { PrintStateWatcher } from './PrintStateWatcher'

const PRINTER = makePrinter()

function watch(printer = PRINTER) {
  const onStatus = vi.fn()
  const rendered = setup(<PrintStateWatcher printer={printer} onStatus={onStatus} />)

  return { ...rendered, onStatus }
}

describe('PrintStateWatcher', () => {
  it('reports nothing until the printer has spoken, so silence is never taken for idle', async () => {
    const { onStatus } = watch()
    await act(async () => {})
    expect(onStatus).not.toHaveBeenCalledWith('printer-1', 'idle')
    expect(onStatus).toHaveBeenLastCalledWith('printer-1', null)
  })

  it('reports idle when the first event blocks nothing, and printing once something is blocked', async () => {
    const { onStatus, emit } = watch()
    await act(async () => { emit.printState({ printerId: 'printer-1', blockedActions: [], at: 1 }) })
    expect(onStatus).toHaveBeenLastCalledWith('printer-1', 'idle')
    await act(async () => { emit.printState({ printerId: 'printer-1', blockedActions: ['print'], at: 2 }) })
    expect(onStatus).toHaveBeenLastCalledWith('printer-1', 'printing')
  })

  it('ignores events of other printers', async () => {
    const { onStatus, emit } = watch()
    await act(async () => { emit.printState({ printerId: 'printer-2', blockedActions: [], at: 1 }) })
    expect(onStatus).not.toHaveBeenCalledWith('printer-1', 'idle')
  })

  it('takes its report back when it goes away', async () => {
    const { onStatus, emit, unmount } = watch()
    await act(async () => { emit.printState({ printerId: 'printer-1', blockedActions: [], at: 1 }) })
    unmount()
    expect(onStatus).toHaveBeenLastCalledWith('printer-1', null)
  })
})
