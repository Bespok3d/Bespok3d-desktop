// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { installB3d } from '../../../test/b3d-mock'
import { useAutoUpdatePlugins } from './useAutoUpdatePlugins'

describe('useAutoUpdatePlugins', () => {
  it('reads the plugins already set to update automatically', async () => {
    installB3d({ settings: { get: vi.fn().mockResolvedValue({ autoUpdatePlugins: ['wled'] }) } })
    const { result } = renderHook(() => useAutoUpdatePlugins())

    await waitFor(() => expect(result.current.isAutoUpdated('wled')).toBe(true))
    expect(result.current.isAutoUpdated('afc-lite')).toBe(false)
    expect(result.current.pluginIds).toEqual(['wled'])
  })

  it('says the list is not known until the saved list has been read', async () => {
    installB3d({ settings: { get: vi.fn().mockResolvedValue({ autoUpdatePlugins: [] }) } })
    const { result } = renderHook(() => useAutoUpdatePlugins())

    expect(result.current.loaded).toBe(false)
    await waitFor(() => expect(result.current.loaded).toBe(true))
  })

  it('switching a plugin on saves it next to the ones already on', async () => {
    const { b3d } = installB3d({ settings: { get: vi.fn().mockResolvedValue({ autoUpdatePlugins: ['wled'] }) } })
    const { result } = renderHook(() => useAutoUpdatePlugins())
    await waitFor(() => expect(result.current.isAutoUpdated('wled')).toBe(true))

    act(() => { result.current.setAutoUpdate('afc-lite', true) })

    await waitFor(() => expect(b3d.settings.set).toHaveBeenCalledWith({ autoUpdatePlugins: ['wled', 'afc-lite'] }))
    expect(result.current.isAutoUpdated('afc-lite')).toBe(true)
  })

  it('switching a plugin off removes only that plugin', async () => {
    const { b3d } = installB3d({ settings: { get: vi.fn().mockResolvedValue({ autoUpdatePlugins: ['wled', 'afc-lite'] }) } })
    const { result } = renderHook(() => useAutoUpdatePlugins())
    await waitFor(() => expect(result.current.isAutoUpdated('afc-lite')).toBe(true))

    act(() => { result.current.setAutoUpdate('wled', false) })

    await waitFor(() => expect(b3d.settings.set).toHaveBeenCalledWith({ autoUpdatePlugins: ['afc-lite'] }))
    expect(result.current.isAutoUpdated('wled')).toBe(false)
  })
})

describe('useAutoUpdatePlugins with a saved list that changes under it', () => {
  it('a switch flipped before the saved list loads keeps the plugins already on', async () => {
    const { b3d } = installB3d({ settings: { get: vi.fn().mockResolvedValue({ autoUpdatePlugins: ['wled'] }) } })
    const { result } = renderHook(() => useAutoUpdatePlugins())

    act(() => { result.current.setAutoUpdate('afc-lite', true) })

    await waitFor(() => expect(b3d.settings.set).toHaveBeenCalledWith({ autoUpdatePlugins: ['wled', 'afc-lite'] }))
    await waitFor(() => expect(result.current.isAutoUpdated('afc-lite')).toBe(true))
    expect(result.current.isAutoUpdated('wled')).toBe(true)
  })

  it('keeps a plugin another screen switched on after this one loaded', async () => {
    const get = vi.fn()
      .mockResolvedValueOnce({ autoUpdatePlugins: ['wled'] })
      .mockResolvedValueOnce({ autoUpdatePlugins: ['wled', 'spoolman'] })
    const { b3d } = installB3d({ settings: { get } })
    const { result } = renderHook(() => useAutoUpdatePlugins())
    await waitFor(() => expect(result.current.isAutoUpdated('wled')).toBe(true))

    act(() => { result.current.setAutoUpdate('afc-lite', true) })

    await waitFor(() => expect(b3d.settings.set).toHaveBeenCalledWith({ autoUpdatePlugins: ['wled', 'spoolman', 'afc-lite'] }))
  })
})
