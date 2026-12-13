// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { installB3d } from '../../../test/b3d-mock'
import { DEFAULT_PRIMARY_CHANNEL } from '../../../data/channels'
import { useChannelPrefs } from './useChannelPrefs'

describe('useChannelPrefs per-plugin override', () => {
  beforeEach(() => {
    localStorage.clear()
    installB3d()
  })

  it('a plugin set to its own channel follows the default again after "Use my default"', () => {
    const { result } = renderHook(() => useChannelPrefs())

    act(() => { result.current.setPref('wled', 'testing') })
    expect(result.current.ceilingFor('wled')).toBe('testing')

    act(() => { result.current.clearPref('wled') })
    expect(result.current.ceilingFor('wled')).toBe(DEFAULT_PRIMARY_CHANNEL)
    expect(result.current.prefs).toEqual({})
  })

  it('dropping one plugin override keeps the others', () => {
    const { result } = renderHook(() => useChannelPrefs())

    act(() => { result.current.setPref('wled', 'testing') })
    act(() => { result.current.setPref('afc-lite', 'lts') })
    act(() => { result.current.clearPref('wled') })

    expect(result.current.prefs).toEqual({ 'afc-lite': 'lts' })
  })
})
