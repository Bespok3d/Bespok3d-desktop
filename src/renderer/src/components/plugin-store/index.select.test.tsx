// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import type { Mock } from 'vitest'
import { screen, within } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeT } from '../../i18n'
import { makeIndexEntry, makePrinter, makeCapabilities } from '../../test/fixtures'
import type { IndexEntry } from '../../data/types'
import type { PluginConfigField } from '../../data/types'
import { PluginStore } from '.'

const en = makeT('en')

// Each spy carries the signature of the prop it stands in for, taken from the component rather than
// restated here, so the mock is a real substitute for the callback the store calls.
type StoreProps = React.ComponentProps<typeof PluginStore>
type InstallSelected = NonNullable<StoreProps['onInstallSelected']>
type UninstallSelected = NonNullable<StoreProps['onUninstallSelected']>
type SaveVars = NonNullable<StoreProps['onSaveVars']>

interface SelectHandlers {
  onInstallSelected?: Mock<InstallSelected>
  onUninstallSelected?: Mock<UninstallSelected>
  onSaveVars?: Mock<SaveVars>
}

function managedStore(
  handlers: SelectHandlers,
  catalog: IndexEntry[],
  installed: Record<string, string> = {},
  scopeFor?: (field: PluginConfigField) => 'global' | 'printer',
) {
  return setup(
    <PluginStore printer={makePrinter({ status: 'managed' })} grouped={false} onInstallSelected={(handlers.onInstallSelected ?? vi.fn()) as (printerId: string, specs: PluginUpdateSpec[]) => void} onUninstallSelected={(handlers.onUninstallSelected ?? vi.fn()) as (printerId: string, pluginIds: string[], cascade: boolean) => void} onSaveVars={handlers.onSaveVars as (save: import('../../data/plugin-vars/types').PluginVarsSave) => void} scopeFor={scopeFor} />,
    { withCatalog: true, catalog, b3d: { store: { capabilities: vi.fn().mockResolvedValue(makeCapabilities(installed)) } } },
  )
}

describe('PluginStore multi-select install', () => {
  it('selects an installable plugin and dispatches one batch install spec', async () => {
    const onInstallSelected = vi.fn<InstallSelected>()
    const { user } = managedStore({ onInstallSelected }, [makeIndexEntry({ name: 'demo-a', title: 'Alpha', version: '1.0.0' })])

    await user.click(await screen.findByRole('button', { name: en('store.select') }))
    await user.click(screen.getByText(en('store.select_install')))
    await user.click(screen.getByText('Alpha'))
    await user.click(screen.getByRole('button', { name: en('store.install_selected', { count: 1 }) }))

    expect(onInstallSelected).toHaveBeenCalledWith('printer-1', [expect.objectContaining({ pluginId: 'demo-a' })])
  })

  it('captures a required config value before installing', async () => {
    const onInstallSelected = vi.fn<InstallSelected>()
    const onSaveVars = vi.fn<SaveVars>()
    const { user } = managedStore({ onInstallSelected, onSaveVars }, [
      makeIndexEntry({ name: 'spoolman', title: 'Spoolman', version: '1.0.0', config: [{ key: 'SPOOLMAN_SERVER', label: 'Server', type: 'text', required: true }] }),
    ])

    await user.click(await screen.findByRole('button', { name: en('store.select') }))
    await user.click(screen.getByText(en('store.select_install')))
    await user.click(screen.getByText('Spoolman'))
    await user.click(screen.getByRole('button', { name: en('store.install_selected', { count: 1 }) }))

    expect(onInstallSelected).not.toHaveBeenCalled()
    const modal = screen.getByText(en('batch_config.title')).closest('.batch-config-modal') as HTMLElement

    await user.type(within(modal).getByRole('textbox'), 'printer.local')
    // The capture screen carries the per-field scope control, hint-preset (this legacy wire field
    // reaches the flow stamped 'global' by entryToPlugin); flip this one to This printer.
    await user.click(within(modal).getByRole('button', { name: en('store.scope_this_printer') }))
    await user.click(within(modal).getByRole('button', { name: en('batch_config.install', { count: 1 }) }))

    expect(onInstallSelected).toHaveBeenCalledWith('printer-1', [
      expect.objectContaining({ pluginId: 'spoolman', vars: { SPOOLMAN_SERVER: 'printer.local' } }),
    ])
    // The captured values persist scope-aware: field defs ride along and the modal's explicit
    // choices reach the save, so the value lands in the scope the user picked.
    expect(onSaveVars).toHaveBeenCalledWith({
      values: { SPOOLMAN_SERVER: 'printer.local' },
      fields: [expect.objectContaining({ key: 'SPOOLMAN_SERVER', scope: 'global' })],
      scopeChoices: { SPOOLMAN_SERVER: 'printer' },
    })
  })

  it('keeps a printer override scoped to this printer when confirming saved required values', async () => {
    const onSaveVars = vi.fn()
    const { user } = managedStore({ onSaveVars }, [
      makeIndexEntry({ name: 'spoolman', title: 'Spoolman', config: [{ key: 'SERVER', label: 'Server', type: 'text', required: true }] }),
    ], {}, () => 'printer')
    await user.click(await screen.findByRole('button', { name: en('store.select') }))
    await user.click(screen.getByText(en('store.select_install')))
    await user.click(screen.getByText('Spoolman'))
    await user.click(screen.getByRole('button', { name: en('store.install_selected', { count: 1 }) }))
    const modal = screen.getByText(en('batch_config.title')).closest('.batch-config-modal') as HTMLElement
    expect(within(modal).getByRole('button', { name: en('store.scope_this_printer') })).toHaveClass('active')
    await user.type(within(modal).getByRole('textbox'), 'printer.local')
    await user.click(within(modal).getByRole('button', { name: en('batch_config.install', { count: 1 }) }))
    expect(onSaveVars).toHaveBeenCalledWith(expect.objectContaining({ scopeChoices: { SERVER: 'printer' } }))
  })

  it('offers no select mode for a printer that is not managed', async () => {
    setup(
      <PluginStore printer={makePrinter({ status: 'online' })} grouped={false} onInstallSelected={vi.fn()} />,
      { withCatalog: true, catalog: [makeIndexEntry({ name: 'demo-a', title: 'Alpha' })] },
    )
    await screen.findByText('Alpha')
    expect(screen.queryByRole('button', { name: en('store.select') })).not.toBeInTheDocument()
  })
})

type UserEvent = ReturnType<typeof setup>['user']

// Open the select menu, choose uninstall-select, and pick one installed card by its title.
async function pickToUninstall(user: UserEvent, cardTitle: string) {
  await user.click(await screen.findByRole('button', { name: en('store.select') }))
  await user.click(await screen.findByText(en('store.select_uninstall')))
  await user.click(screen.getByText(cardTitle))
  await user.click(screen.getByRole('button', { name: en('store.uninstall_selected', { count: 1 }) }))
}

describe('PluginStore multi-select uninstall', () => {
  it('selects an installed plugin and dispatches one batch uninstall', async () => {
    const onUninstallSelected = vi.fn<UninstallSelected>()
    const { user } = managedStore(
      { onUninstallSelected },
      [makeIndexEntry({ name: 'demo-a', title: 'Alpha', version: '1.0.0' })],
      { 'demo-a': '1.0.0' },
    )

    await pickToUninstall(user, 'Alpha')

    expect(onUninstallSelected).toHaveBeenCalledWith('printer-1', ['demo-a'], false)
  })

  it('confirms a cascade when a pick still has an installed dependent, then removes with cascade', async () => {
    const onUninstallSelected = vi.fn<UninstallSelected>()
    const { user } = managedStore(
      { onUninstallSelected },
      [
        makeIndexEntry({ name: 'rfid', title: 'Rfid', version: '1.0.0' }),
        makeIndexEntry({ name: 'spoolman', title: 'Spoolman', version: '1.0.0', deps: ['rfid'] }),
      ],
      { rfid: '1.0.0', spoolman: '1.0.0' },
    )

    await pickToUninstall(user, 'Rfid')

    expect(onUninstallSelected).not.toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: en('store.uninstall_cascade.confirm') }))

    expect(onUninstallSelected).toHaveBeenCalledWith('printer-1', ['rfid'], true)
  })
})
