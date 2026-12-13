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
  })

  it('switching a plugin on saves it next to the ones already on', async () => {
    const { b3d } = installB3d({ settings: { get: vi.fn().mockResolvedValue({ autoUpdatePlugins: ['wled'] }) } })
    const { result } = renderHook(() => useAutoUpdatePlugins())
    await waitFor(() => expect(result.current.isAutoUpdated('wled')).toBe(true))

    act(() => { result.current.setAutoUpdate('afc-lite', true) })

    expect(b3d.settings.set).toHaveBeenCalledWith({ autoUpdatePlugins: ['wled', 'afc-lite'] })
    expect(result.current.isAutoUpdated('afc-lite')).toBe(true)
  })

  it('switching a plugin off removes only that plugin', async () => {
    const { b3d } = installB3d({ settings: { get: vi.fn().mockResolvedValue({ autoUpdatePlugins: ['wled', 'afc-lite'] }) } })
    const { result } = renderHook(() => useAutoUpdatePlugins())
    await waitFor(() => expect(result.current.isAutoUpdated('afc-lite')).toBe(true))

    act(() => { result.current.setAutoUpdate('wled', false) })

    expect(b3d.settings.set).toHaveBeenCalledWith({ autoUpdatePlugins: ['afc-lite'] })
    expect(result.current.isAutoUpdated('wled')).toBe(false)
  })
})
