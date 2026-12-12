// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import type { Mock } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makeT } from '../../../i18n'
import { makePlugin, makeIndexEntry } from '../../../test/fixtures'
import { PluginPanel } from '.'
import type { B3d } from '../../../test/b3d-mock'

const en = makeT('en')

// The spy carries the signature of the IPC call it stands in for, taken from the b3d surface rather
// than restated here, so the mock is a real substitute for the call the panel makes.
type Uninstall = B3d['store']['uninstall']

function renderInstalled(uninstall: Mock<Uninstall>, installedIds: string[]) {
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
      b3d: { store: { uninstall: uninstall as (printerId: string, pluginId: string, cascade?: boolean) => Promise<string[]> } },
    },
  )
}

describe('PluginPanel uninstall + cascade wiring', () => {
  it('uninstalls directly when nothing depends on the plugin', async () => {
    var uninstall = vi.fn<Uninstall>().mockResolvedValue([])
    var { user } = renderInstalled(uninstall, ['rfid-ntag'])
    await user.click(screen.getByRole('button', { name: en('btn.uninstall') }))
    expect(uninstall).toHaveBeenCalledWith('printer-1', 'rfid-ntag', undefined)
  })

  it('warns about dependents and cascades on confirm', async () => {
    var uninstall = vi.fn<Uninstall>().mockResolvedValue([])
    var { user } = renderInstalled(uninstall, ['rfid-ntag', 'spoolman'])
    await user.click(screen.getByRole('button', { name: en('btn.uninstall') }))

    expect(await screen.findByText(en('store.cascade.title'))).toBeInTheDocument()
    expect(screen.getByText(en('store.cascade.summary', { plugin: 'RFID NTAG', deps: 'spoolman' }))).toBeInTheDocument()
    expect(uninstall).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: en('store.cascade.confirm') }))
    expect(uninstall).toHaveBeenCalledWith('printer-1', 'rfid-ntag', true)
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
