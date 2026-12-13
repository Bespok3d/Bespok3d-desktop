// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makeT } from '../../../i18n'
import { makePlugin, makeSource, makeIndexEntry } from '../../../test/fixtures'
import { PluginPanel } from '.'

const en = makeT('en')
const SIDELOADED = makeSource({ local: true, trust: 'any', registryUrl: 'local', label: 'This computer' })
const BOTH_PRINTERS = { printers: [{ id: 'printer-big', nick: 'Big U1' }, { id: 'printer-small', nick: 'Junior' }], hasOtherSource: false }
const JUNIOR_ONLY_REMOVED: LocalRemoveResult = {
  removedFrom: [{ printerId: 'printer-small', nick: 'Junior', installedIds: ['spoolman'] }],
  failedOn: [{ printerId: 'printer-big', nick: 'Big U1', reason: 'timed out' }],
  packageError: null,
}

function renderSideloaded(selectedPrinterId: string) {
  const remove = vi.fn<(id: string, uninstallFrom: string[]) => Promise<LocalRemoveResult>>().mockResolvedValue(JUNIOR_ONLY_REMOVED)
  const onOperationDone = vi.fn()
  const onClose = vi.fn()
  const rendered = setup(
    <PluginPanel
      plugin={makePlugin({ id: 'webcam-usb', name: 'webcam-usb', title: 'USB Camera', sources: [makeSource(), SIDELOADED] })}
      initialTab="versions"
      installed={true} hasUpdate={false} printerId={selectedPrinterId} installedVersion="1.0.0"
      allInstalledIds={['webcam-usb']} onClose={onClose} onOperationDone={onOperationDone}
    />,
    {
      withCatalog: true,
      catalog: [makeIndexEntry({ name: 'webcam-usb' })],
      b3d: { localStore: { removeContext: vi.fn().mockResolvedValue(BOTH_PRINTERS), remove } },
    },
  )

  return { ...rendered, onOperationDone, onClose }
}

async function removeFromBothPrinters(user: ReturnType<typeof setup>['user']) {
  await user.click(screen.getByRole('button', { name: en('panel.versions.remove_local') }))
  await user.click(await screen.findByRole('button', { name: en('store.local_remove.remove_all') }))
}

// The store view follows the selected printer only. A removal that reached it must update that view,
// even when another printer refused, and a printer the user is not looking at must not be mistaken for it.
describe('the store view after removing a sideloaded plugin from several printers', () => {
  it('updates the selected printer when the plugin left it', async () => {
    const { user, onOperationDone, onClose } = renderSideloaded('printer-small')
    await removeFromBothPrinters(user)

    await vi.waitFor(() => expect(onOperationDone).toHaveBeenCalledWith(['spoolman'], 'webcam-usb', 'uninstall', undefined))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('leaves the selected printer alone when the plugin could not leave it', async () => {
    const { user, onOperationDone } = renderSideloaded('printer-big')
    await removeFromBothPrinters(user)

    expect(await screen.findByText(en('store.local_remove.incomplete_title', { plugin: 'USB Camera' }))).toBeInTheDocument()
    expect(onOperationDone).not.toHaveBeenCalled()
  })
})
