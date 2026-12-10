// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useMenuOpensSettings } from './menu-settings'
import { installB3d } from '../test/b3d-mock'

describe('the app menu opening Settings', () => {
  it('opens Settings where the gear would on Cmd+, and the matching pane for Updates and About', () => {
    const { emit } = installB3d()
    const openSettingsAt = vi.fn()
    renderHook(() => useMenuOpensSettings(openSettingsAt))

    emit.openSettingsFromMenu()
    emit.openUpdateSettings()
    emit.openAbout()

    expect(openSettingsAt.mock.calls).toEqual([[undefined], ['update'], ['about']])
  })
})
