// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
// A dependency the batch brings along is installed like any member, so a setting it needs is asked on
// the same screen before the install, never left to fail on the printer.
import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useCollectionInstall } from './useCollectionInstall'
import { useBatchInstall } from './useBatchInstall'
import { makePlugin } from '../../../test/fixtures'

const SERVER_FIELD = { key: 'SERVER', label: 'Server', type: 'text' as const, scope: 'global' as const, required: true }
const NEEDS_SERVER = makePlugin({ id: 'needs-server', config: [SERVER_FIELD] })
const DEPENDENT = makePlugin({ id: 'dependent', deps: ['needs-server'] })
const CATALOG = [DEPENDENT, NEEDS_SERVER]

type InstallSelected = (printerId: string, specs: PluginUpdateSpec[]) => void

function batchContext(onInstallSelected: InstallSelected) {
  return {
    catalogPlugins: CATALOG,
    installedIds: [],
    deactivatedIds: [],
    savedVars: {},
    printerId: 'printer-0001',
    printActive: false,
    blockedActions: [],
    onInstallSelected,
  }
}

describe('a dependency brought in by an install-all', () => {
  it('shows the dependency on the settings screen and installs it with the value given there', () => {
    const onInstallSelected = vi.fn<InstallSelected>()
    const { result } = renderHook(() => useCollectionInstall(batchContext(onInstallSelected)))

    act(() => result.current.installMembers([DEPENDENT]))
    expect(result.current.configPlugins?.map((plugin) => plugin.id)).toEqual(['needs-server'])
    act(() => result.current.confirmConfig({ 'needs-server': { SERVER: 'spoolman.local' } }))
    expect(onInstallSelected.mock.calls[0][1]).toContainEqual(expect.objectContaining({ pluginId: 'needs-server', vars: { SERVER: 'spoolman.local' } }))
  })
})

describe('a dependency brought in by install selected', () => {
  it('shows the dependency on the settings screen and installs it with the value given there', () => {
    const onInstallSelected = vi.fn<InstallSelected>()
    const { result } = renderHook(() => useBatchInstall(batchContext(onInstallSelected)))

    act(() => result.current.enter())
    act(() => result.current.toggle('dependent'))
    act(() => result.current.begin())
    expect(result.current.configPlugins?.map((plugin) => plugin.id)).toEqual(['needs-server'])
    act(() => result.current.confirmConfig({ 'needs-server': { SERVER: 'spoolman.local' } }))
    expect(onInstallSelected.mock.calls[0][1]).toContainEqual(expect.objectContaining({ pluginId: 'needs-server', vars: { SERVER: 'spoolman.local' } }))
  })
})
