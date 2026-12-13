// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { makePlugin } from '../../../../test/fixtures'
import { saveValuesToScopes, effectiveScope, localScopeKey } from '../../../../data/plugin-vars'
import type { ScopedPluginVars, PluginVarsSave } from '../../../../data/plugin-vars'
import type { PluginConfigField } from '../../../../data/types'
import { installB3d } from '../../../../test/b3d-mock'
import { displacedMissingSettings } from '../../../../data/ports/displaced-refusal'
import { errorMessage } from '../../../../utils/errorMessage'
import { missingSettingMessage } from '../../../../../../main/store/missing-setting'
import { usePanelConfigState, uiPortControls } from './config-tab'

const LOCATION_FIELD: PluginConfigField = { key: 'SPOOLMAN_LOCATION', label: 'Location', type: 'text', scope: 'global' }
const SPOOLMAN_PLUGIN = makePlugin({ id: 'spoolman', title: 'Spoolman', config: [LOCATION_FIELD] })
const PRINTER_KEY = 'aaaaaaaa-1111-2222-3333-444444444444'

// One open panel wired exactly as App wires it: scope presets derive from the shared store, and
// every save folds back into it for the printer in context.
function openPanel(sharedStore: { scopedVars: ScopedPluginVars }) {
  function scopeFor(field: PluginConfigField) {
    return effectiveScope(sharedStore.scopedVars, PRINTER_KEY, field)
  }
  function persistSave(save: PluginVarsSave) {
    sharedStore.scopedVars = saveValuesToScopes(sharedStore.scopedVars, PRINTER_KEY, save)
  }

  return renderHook(() => usePanelConfigState({
    plugin: SPOOLMAN_PLUGIN, plugins: [SPOOLMAN_PLUGIN], installed: true, installedIds: ['spoolman'],
    savedVars: {}, printerId: 'printer-1', scopeFor, onSaveVars: persistSave,
  }))
}

describe('usePanelConfigState scope-flip retention', () => {
  it('a flip persists immediately through onSaveVars with the shown value and the explicit choice', () => {
    const onSaveVars = vi.fn()
    const { result } = renderHook(() => usePanelConfigState({
      plugin: SPOOLMAN_PLUGIN, plugins: [SPOOLMAN_PLUGIN], installed: true, installedIds: ['spoolman'],
      savedVars: {}, printerId: 'printer-1', onSaveVars,
    }))

    act(() => result.current.setFieldScope('SPOOLMAN_LOCATION', 'printer', 'Shelf A'))

    expect(onSaveVars).toHaveBeenCalledWith({
      values: { SPOOLMAN_LOCATION: 'Shelf A' },
      fields: [LOCATION_FIELD],
      scopeChoices: { SPOOLMAN_LOCATION: 'printer' },
    })
    expect(result.current.multiScopes.SPOOLMAN_LOCATION).toBe('printer')
  })

  it('a flip WITHOUT a value edit survives a panel close and reopen (the R5 retention regression)', () => {
    const sharedStore = { scopedVars: {} as ScopedPluginVars }
    const firstOpen = openPanel(sharedStore)

    act(() => firstOpen.result.current.setFieldScope('SPOOLMAN_LOCATION', 'printer', 'Shelf A'))
    firstOpen.unmount()

    expect(sharedStore.scopedVars.SPOOLMAN_LOCATION).toEqual({ [localScopeKey(PRINTER_KEY)]: 'Shelf A' })
    const reopened = openPanel(sharedStore)
    expect(reopened.result.current.multiScopes.SPOOLMAN_LOCATION).toBe('printer')
  })

  it('flipping back to All printers clears the override and a reopened panel derives global again', () => {
    const sharedStore = { scopedVars: { SPOOLMAN_LOCATION: { [localScopeKey(PRINTER_KEY)]: 'Shelf A' } } }
    const firstOpen = openPanel(sharedStore)
    expect(firstOpen.result.current.multiScopes.SPOOLMAN_LOCATION).toBe('printer')

    act(() => firstOpen.result.current.setFieldScope('SPOOLMAN_LOCATION', 'global', 'Shelf A'))
    firstOpen.unmount()

    expect(sharedStore.scopedVars.SPOOLMAN_LOCATION).toEqual({ global: 'Shelf A' })
    const reopened = openPanel(sharedStore)
    expect(reopened.result.current.multiScopes.SPOOLMAN_LOCATION).toBe('global')
  })
})

const SERVER_FIELD: PluginConfigField = { key: 'SPOOLMAN_SERVER', label: 'Server', type: 'text', default: 'localhost', scope: 'global' }
const serverPlugin = makePlugin({ id: 'spoolman', title: 'Spoolman', config: [SERVER_FIELD] })

function openWith(installed: boolean) {
  return renderHook(() => usePanelConfigState({
    plugin: serverPlugin, plugins: [serverPlugin], installed, installedIds: installed ? ['spoolman'] : [],
    savedVars: {}, printerId: 'printer-1',
  }))
}

describe('usePanelConfigState values an Update sends', () => {
  it('an installed plugin with no saved value sends no default, so the printer keeps its own', () => {
    expect(openWith(true).result.current.sendVars).toEqual({})
  })

  it('a fresh install still sends the default it shows', () => {
    expect(openWith(false).result.current.sendVars).toEqual({ SPOOLMAN_SERVER: 'localhost' })
  })

  it('an update that brings a setting the printer never held shows it as new and sends what the form shows', async () => {
    installB3d({ store: { pluginConfig: vi.fn().mockResolvedValue({}) } })
    const panel = openWith(true)

    await waitFor(() => expect(panel.result.current.newSettings).toEqual([SERVER_FIELD]))
    expect(panel.result.current.sendVars).toEqual({ SPOOLMAN_SERVER: 'localhost' })
  })

  it('a setting the printer already holds is not new and keeps the printer value', async () => {
    const pluginConfig = vi.fn().mockResolvedValue({ SPOOLMAN_SERVER: 'spoolman.example' })
    installB3d({ store: { pluginConfig } })
    const panel = openWith(true)

    await waitFor(() => expect(pluginConfig).toHaveBeenCalledWith('printer-1', 'spoolman'))
    await act(async () => {})
    expect(panel.result.current.newSettings).toEqual([])
    expect(panel.result.current.sendVars).toEqual({})
  })

})

// A printer that would not say what it holds left every required setting unasked, and the Update then
// went out without a value the printer may lack, to be refused there.
describe('usePanelConfigState when the printer does not say what it holds', () => {
  const KEY_FIELD: PluginConfigField = { key: 'SPOOLMAN_API_KEY', label: 'API key', type: 'text', scope: 'global', required: true }
  const keyedPlugin = makePlugin({ id: 'spoolman', title: 'Spoolman', config: [SERVER_FIELD, KEY_FIELD] })

  function openKeyed() {
    return renderHook(() => usePanelConfigState({
      plugin: keyedPlugin, plugins: [keyedPlugin], installed: true, installedIds: ['spoolman'], savedVars: {}, printerId: 'printer-1',
    }))
  }

  it('asks every required setting when the printer would not answer', async () => {
    installB3d({ store: { pluginConfig: vi.fn().mockRejectedValue(new Error('connect ETIMEDOUT')) } })
    const panel = openKeyed()

    await waitFor(() => expect(panel.result.current.newSettings).toEqual([KEY_FIELD]))
    expect(panel.result.current.unseenSettings).toEqual([KEY_FIELD])
  })

  it('asks every required setting when its daemon is too old to answer', async () => {
    installB3d({ store: { pluginConfig: vi.fn().mockResolvedValue(null) } })
    const panel = openKeyed()

    await waitFor(() => expect(panel.result.current.newSettings).toEqual([KEY_FIELD]))
  })

  it('does not ask a locked setting, which the printer may hold and which can then no longer change', async () => {
    const lockedField: PluginConfigField = { key: 'SPOOLMAN_MODE', label: 'Mode', type: 'text', scope: 'global', required: true, userEditable: false }
    const lockedPlugin = makePlugin({ id: 'spoolman', title: 'Spoolman', config: [SERVER_FIELD, KEY_FIELD, lockedField] })
    installB3d({ store: { pluginConfig: vi.fn().mockResolvedValue(null) } })
    const panel = renderHook(() => usePanelConfigState({
      plugin: lockedPlugin, plugins: [lockedPlugin], installed: true, installedIds: ['spoolman'], savedVars: {}, printerId: 'printer-1',
    }))

    await waitFor(() => expect(panel.result.current.newSettings).toEqual([KEY_FIELD]))
  })

  it('asks nothing extra while the answer is still on its way', () => {
    installB3d({ store: { pluginConfig: vi.fn().mockReturnValue(new Promise(() => {})) } })

    expect(openKeyed().result.current.newSettings).toEqual([])
  })
})

describe('usePanelConfigState waiting for the printer', () => {
  it('counts the settings as unknown while the printer has not answered yet', async () => {
    const answer = { resolve: (_held: Record<string, string>) => {} }
    installB3d({ store: { pluginConfig: vi.fn().mockReturnValue(new Promise((resolve) => { answer.resolve = resolve })) } })
    const panel = openWith(true)

    expect(panel.result.current.heldValuesPending).toBe(true)
    await act(async () => answer.resolve({ SPOOLMAN_SERVER: 'spoolman.example' }))
    expect(panel.result.current.heldValuesPending).toBe(false)
  })

  it('does not wait for the printer on a plugin with no settings to ask, so its Update goes out at once', () => {
    installB3d({ store: { pluginConfig: vi.fn().mockReturnValue(new Promise(() => {})) } })
    const bare = makePlugin({ id: 'bare', title: 'Bare' })
    const panel = renderHook(() => usePanelConfigState({
      plugin: bare, plugins: [bare], installed: true, installedIds: ['bare'], savedVars: {}, printerId: 'printer-1',
    }))

    expect(panel.result.current.heldValuesPending).toBe(false)
  })

  it('asks the printer again after values are applied, so a setting it now holds is no longer new', async () => {
    const pluginConfig = vi.fn().mockResolvedValueOnce({}).mockResolvedValue({ SPOOLMAN_SERVER: 'localhost' })
    installB3d({ store: { pluginConfig } })
    const panel = openWith(true)
    await waitFor(() => expect(panel.result.current.newSettings).toEqual([SERVER_FIELD]))

    act(() => panel.result.current.saveConfigVars({ SPOOLMAN_SERVER: 'localhost' }))
    await waitFor(() => expect(panel.result.current.newSettings).toEqual([]))
    expect(pluginConfig).toHaveBeenCalledTimes(2)
  })
})

// Claiming a port moves the UI holding it; the printer can refuse that moved UI for a setting with no
// value, and the Config tab that asked for the port showed its own setting labels for it.
describe('uiPortControls claiming a port a refused plugin holds', () => {
  const PORT_FIELD: PluginConfigField = { key: 'FLUIDD_PORT', label: 'Port', type: 'http-port', scope: 'global', default: '80' }
  const MOVED_PORT_FIELD: PluginConfigField = { key: 'MAINSAIL_PORT', label: 'Port', type: 'http-port', scope: 'global', default: '81' }
  const HOST_FIELD: PluginConfigField = { key: 'MOONRAKER_HOST', label: 'Moonraker address', type: 'text', scope: 'global' }
  const claimant = makePlugin({ id: 'fluidd', title: 'Fluidd', config: [PORT_FIELD] })
  const movedPlugin = makePlugin({ id: 'mainsail', title: 'Mainsail', config: [MOVED_PORT_FIELD, HOST_FIELD] })

  async function claimFailure(printerRefusal: Error): Promise<string> {
    installB3d({ store: { reconfigure: vi.fn().mockRejectedValue(printerRefusal) } })
    const { portClaim } = uiPortControls({
      plugin: claimant, plugins: [claimant, movedPlugin], installedIds: ['fluidd', 'mainsail'],
      savedVars: { FLUIDD_PORT: '81', MAINSAIL_PORT: '80' }, printerId: 'printer-1',
    })

    return portClaim.claim(80).then(() => 'claimed', (failure: unknown) => errorMessage(failure))
  }

  it('names the moved plugin and its own setting label', async () => {
    const refusal = `Error invoking remote method 'store:reconfigure': Error: ${missingSettingMessage(['MOONRAKER_HOST'])}`

    expect(displacedMissingSettings(await claimFailure(new Error(refusal)))).toEqual([{ pluginTitle: 'Mainsail', settings: 'Moonraker address' }])
  })

  it('passes any other failure through as it came', async () => {
    expect(await claimFailure(new Error('connect ETIMEDOUT'))).toBe('connect ETIMEDOUT')
  })
})
