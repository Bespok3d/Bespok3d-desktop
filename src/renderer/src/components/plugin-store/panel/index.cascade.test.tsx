// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import type { Mock } from 'vitest'
import { screen, within } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makeT } from '../../../i18n'
import { makePlugin, makeIndexEntry, makeCapabilities } from '../../../test/fixtures'
import { PluginPanel } from '.'
import type { B3d } from '../../../test/b3d-mock'

const en = makeT('en')

// The spy carries the signature of the IPC call it stands in for, taken from the b3d surface rather
// than restated here, so the mock is a real substitute for the call the panel makes.
type Uninstall = B3d['store']['uninstall']
type BackupData = B3d['store']['backupData']

function renderInstalled(uninstall: Mock<Uninstall>, installedIds: string[], backupData?: Mock<BackupData>) {
  return setup(
    <PluginPanel
      plugin={makePlugin({ id: 'rfid-ntag', name: 'rfid-ntag', title: 'RFID NTAG' })}
      installed={true}
      hasUpdate={false}
      printerId="printer-1"
      installedVersion="1.0.0"
      allInstalledIds={installedIds}
      onClose={vi.fn()}
      onOperationDone={vi.fn()}
    />,
    {
      withCatalog: true,
      catalog: [makeIndexEntry({ name: 'rfid-ntag' }), makeIndexEntry({ name: 'spoolman', deps: ['rfid-ntag'] })],
      b3d: {
        store: {
          uninstall, ...(backupData ? { backupData } : {}),
          capabilities: vi.fn().mockResolvedValue(makeCapabilities(Object.fromEntries(installedIds.map((pluginId) => [pluginId, '1.0.0'])))),
        },
      },
    },
  )
}

// The panel is a dialog too, so the confirm is found by its title and searched on its own.
async function confirmDialog(title: string) {
  var heading = await screen.findByText(title)

  return within(heading.closest('[role="dialog"]') as HTMLElement)
}

async function openUninstallConfirm(user: ReturnType<typeof setup>['user']) {
  await user.click(screen.getByRole('button', { name: en('btn.uninstall') }))

  return confirmDialog(en('store.uninstall.title', { plugin: 'RFID NTAG' }))
}

async function openEraseWithBackup(user: ReturnType<typeof setup>['user']) {
  var dialog = await openUninstallConfirm(user)
  await user.click(dialog.getByRole('checkbox', { name: en('store.uninstall.erase') }))
  await user.click(dialog.getByRole('checkbox', { name: en('store.uninstall.backup') }))

  return dialog
}

describe('PluginPanel uninstall + cascade wiring', () => {
  it('asks first, then uninstalls when nothing depends on the plugin', async () => {
    var uninstall = vi.fn<Uninstall>().mockResolvedValue([])
    var { user } = renderInstalled(uninstall, ['rfid-ntag'])
    var dialog = await openUninstallConfirm(user)
    expect(uninstall).not.toHaveBeenCalled()
    expect(dialog.getByRole('checkbox', { name: en('store.uninstall.erase') })).not.toBeChecked()

    await user.click(dialog.getByRole('button', { name: en('btn.uninstall') }))
    expect(uninstall).toHaveBeenCalledWith('printer-1', 'rfid-ntag', false, false)
  })

  it('erases the data when the erase box is ticked', async () => {
    var uninstall = vi.fn<Uninstall>().mockResolvedValue([])
    var { user } = renderInstalled(uninstall, ['rfid-ntag'])
    var dialog = await openUninstallConfirm(user)
    await user.click(dialog.getByRole('checkbox', { name: en('store.uninstall.erase') }))

    await user.click(dialog.getByRole('button', { name: en('btn.uninstall') }))
    expect(uninstall).toHaveBeenCalledWith('printer-1', 'rfid-ntag', false, true)
  })

  it('keeps the erase choice when a failed uninstall is retried', async () => {
    var uninstall = vi.fn<Uninstall>().mockRejectedValueOnce(new Error('The printer did not answer.')).mockResolvedValue([])
    var { user } = renderInstalled(uninstall, ['rfid-ntag'])
    var dialog = await openUninstallConfirm(user)
    await user.click(dialog.getByRole('checkbox', { name: en('store.uninstall.erase') }))
    await user.click(dialog.getByRole('button', { name: en('btn.uninstall') }))

    await user.click(await screen.findByRole('button', { name: en('btn.retry') }))
    expect(uninstall).toHaveBeenCalledTimes(2)
    expect(uninstall).toHaveBeenLastCalledWith('printer-1', 'rfid-ntag', false, true)
  })

  it('saves the data to a file first, then erases it with the plugin', async () => {
    var uninstall = vi.fn<Uninstall>().mockResolvedValue([])
    var backupData = vi.fn<BackupData>().mockResolvedValue('/Users/me/rfid-ntag-data.tar.gz')
    var { user } = renderInstalled(uninstall, ['rfid-ntag'], backupData)
    var dialog = await openEraseWithBackup(user)

    await user.click(dialog.getByRole('button', { name: en('btn.uninstall') }))
    expect(backupData).toHaveBeenCalledWith('printer-1', 'rfid-ntag')
    await vi.waitFor(() => expect(uninstall).toHaveBeenCalledWith('printer-1', 'rfid-ntag', false, true))
  })

  it('removes nothing and stays open when the save dialog is closed', async () => {
    var uninstall = vi.fn<Uninstall>().mockResolvedValue([])
    var backupData = vi.fn<BackupData>().mockResolvedValue(null)
    var { user } = renderInstalled(uninstall, ['rfid-ntag'], backupData)
    var dialog = await openEraseWithBackup(user)

    await user.click(dialog.getByRole('button', { name: en('btn.uninstall') }))
    await vi.waitFor(() => expect(dialog.getByRole('button', { name: en('btn.uninstall') })).toBeEnabled())
    expect(backupData).toHaveBeenCalledTimes(1)
    expect(uninstall).not.toHaveBeenCalled()
    expect(dialog.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says why when the data could not be saved, and removes nothing', async () => {
    var consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    var uninstall = vi.fn<Uninstall>().mockResolvedValue([])
    var reason = 'RFID NTAG keeps no data on this printer, so there is nothing to back up.'
    var backupData = vi.fn<BackupData>().mockRejectedValue(new Error(`Error invoking remote method 'store:backup-data': Error: ${reason}`))
    var { user } = renderInstalled(uninstall, ['rfid-ntag'], backupData)
    var dialog = await openEraseWithBackup(user)

    await user.click(dialog.getByRole('button', { name: en('btn.uninstall') }))
    expect(await dialog.findByRole('alert')).toHaveTextContent(reason)
    expect(uninstall).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it('warns about dependents and cascades on confirm', async () => {
    var uninstall = vi.fn<Uninstall>().mockResolvedValue([])
    var { user } = renderInstalled(uninstall, ['rfid-ntag', 'spoolman'])
    await user.click(screen.getByRole('button', { name: en('btn.uninstall') }))

    expect(await screen.findByText(en('store.cascade.title'))).toBeInTheDocument()
    expect(screen.getByText(en('store.cascade.summary', { plugin: 'RFID NTAG', deps: 'spoolman' }))).toBeInTheDocument()
    expect(uninstall).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: en('store.cascade.confirm') }))
    expect(uninstall).toHaveBeenCalledWith('printer-1', 'rfid-ntag', true, false)
  })

  it('keeps the plugin when the cascade dialog is cancelled', async () => {
    var uninstall = vi.fn<Uninstall>().mockResolvedValue([])
    var { user } = renderInstalled(uninstall, ['rfid-ntag', 'spoolman'])
    await user.click(screen.getByRole('button', { name: en('btn.uninstall') }))
    await screen.findByText(en('store.cascade.title'))

    await user.click(screen.getByRole('button', { name: en('btn.cancel') }))
    expect(screen.queryByText(en('store.cascade.title'))).not.toBeInTheDocument()
    expect(uninstall).not.toHaveBeenCalled()
  })
})
