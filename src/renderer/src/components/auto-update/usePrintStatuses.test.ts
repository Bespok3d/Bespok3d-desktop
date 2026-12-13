// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { usePrintStatuses } from './usePrintStatuses'

describe('usePrintStatuses', () => {
  it('keeps what each printer reported and drops a printer that reports null', () => {
    const { result } = renderHook(() => usePrintStatuses())
    act(() => result.current.reportPrintState('printer-1', 'idle'))
    act(() => result.current.reportPrintState('printer-2', 'printing'))
    expect(result.current.printStates).toEqual({ 'printer-1': 'idle', 'printer-2': 'printing' })
    act(() => result.current.reportPrintState('printer-1', null))
    expect(result.current.printStates).toEqual({ 'printer-2': 'printing' })
  })

  it('keeps the same object when a report changes nothing', () => {
    const { result } = renderHook(() => usePrintStatuses())
    act(() => result.current.reportPrintState('printer-1', 'idle'))
    const before = result.current.printStates
    act(() => result.current.reportPrintState('printer-1', 'idle'))
    act(() => result.current.reportPrintState('printer-9', null))
    expect(result.current.printStates).toBe(before)
  })
})
