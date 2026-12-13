// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../../test/harness'
import { makePlugin } from '../../../../test/fixtures'
import { makeT } from '../../../../i18n'
import { PanelGates, useLocalRemove, type LocalRemoveHandlers } from './index'

const en = makeT('en')

const plugin = makePlugin({ id: 'webcam-usb', name: 'webcam-usb', title: 'USB Camera' })
const IDLE_OPS = { phase: 'idle' } as never
const NO_GATES = { showDaemonGate: false, showCascadeGate: false } as never

const TWO_PRINTERS = { printers: [{ id: 'printer-big', nick: 'Big U1' }, { id: 'printer-small', nick: 'Junior' }], hasOtherSource: false }

function SideloadedRemoval({ handlers = { onSettled: vi.fn(), onDone: vi.fn() } }: { handlers?: LocalRemoveHandlers }) {
  const localRemove = useLocalRemove(plugin.id, handlers)

  return (
    <>
      <button onClick={localRemove.request}>Remove from this computer</button>
      <PanelGates plugin={plugin} ops={IDLE_OPS} dependents={[]} actions={NO_GATES} localRemove={localRemove} onClose={vi.fn()} />
    </>
  )
}

// A sideloaded package whose removal failed used to leave the user with nothing on screen.
describe('removing a sideloaded plugin that fails', () => {
  it('tells the user the removal failed when the printers it is on cannot be read', async () => {
    const { user } = setup(<SideloadedRemoval />, { b3d: { localStore: { removeContext: vi.fn().mockRejectedValue(new Error('catalog unreadable')) } } })
    await user.click(screen.getByText('Remove from this computer'))
    expect(await screen.findByText('Could not remove USB Camera')).toBeInTheDocument()
  })

  it('tells the user the removal failed when the remove itself fails', async () => {
    const { user } = setup(<SideloadedRemoval />, { b3d: { localStore: { remove: vi.fn().mockRejectedValue(new Error('printer did not answer')) } } })
    await user.click(screen.getByText('Remove from this computer'))
    await user.click(await screen.findByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('Could not remove USB Camera')).toBeInTheDocument()
  })
})

// Removing from several printers used to stop at the first refusal and say nothing had changed, while
// the other printers had already lost the plugin.
describe('removing a sideloaded plugin from several printers', () => {
  it('names the printer that refused and the one that changed, and keeps the panel open', async () => {
    const handlers = { onSettled: vi.fn(), onDone: vi.fn() }
    const removedFrom = [{ printerId: 'printer-small', nick: 'Junior', installedIds: [] }]
    const remove = vi.fn().mockResolvedValue({ removedFrom, failedOn: [{ printerId: 'printer-big', nick: 'Big U1', reason: 'timed out' }], packageError: null })
    const { user } = setup(<SideloadedRemoval handlers={handlers} />, { b3d: { localStore: { removeContext: vi.fn().mockResolvedValue(TWO_PRINTERS), remove } } })
    await user.click(screen.getByText('Remove from this computer'))
    await user.click(await screen.findByRole('button', { name: en('store.local_remove.remove_all') }))

    expect(await screen.findByText(en('store.local_remove.incomplete_title', { plugin: 'USB Camera' }))).toBeInTheDocument()
    expect(screen.getByText(new RegExp(en('store.local_remove.failed_on', { printers: 'Big U1' })))).toBeInTheDocument()
    expect(screen.getByText(new RegExp(en('store.local_remove.removed_from', { printers: 'Junior' })))).toBeInTheDocument()
    expect(screen.queryByText(en('uninstall_error.subtitle'))).not.toBeInTheDocument()
    expect(remove).toHaveBeenCalledWith('webcam-usb', ['printer-big', 'printer-small'])
    expect(handlers.onSettled).toHaveBeenCalledWith(removedFrom)
    expect(handlers.onDone).not.toHaveBeenCalled()
  })

  it('closes the panel once every printer and this computer are done', async () => {
    const handlers = { onSettled: vi.fn(), onDone: vi.fn() }
    const removedFrom = [{ printerId: 'printer-big', nick: 'Big U1', installedIds: [] }, { printerId: 'printer-small', nick: 'Junior', installedIds: [] }]
    const remove = vi.fn().mockResolvedValue({ removedFrom, failedOn: [], packageError: null })
    const { user } = setup(<SideloadedRemoval handlers={handlers} />, { b3d: { localStore: { removeContext: vi.fn().mockResolvedValue(TWO_PRINTERS), remove } } })
    await user.click(screen.getByText('Remove from this computer'))
    await user.click(await screen.findByRole('button', { name: en('store.local_remove.remove_all') }))

    await vi.waitFor(() => expect(handlers.onDone).toHaveBeenCalled())
    expect(handlers.onSettled).toHaveBeenCalledWith(removedFrom)
  })

  it('cannot be closed while the printers are being changed', async () => {
    const remove = vi.fn().mockReturnValue(new Promise(() => {}))
    const { user } = setup(<SideloadedRemoval />, { b3d: { localStore: { removeContext: vi.fn().mockResolvedValue(TWO_PRINTERS), remove } } })
    await user.click(screen.getByText('Remove from this computer'))
    await user.click(await screen.findByRole('button', { name: en('store.local_remove.remove_all') }))
    await user.keyboard('{Escape}')

    expect(screen.getByText(en('store.local_remove.title', { plugin: 'USB Camera' }))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en('btn.cancel') })).toBeDisabled()
    expect(screen.getByRole('button', { name: en('store.local_remove.keep') })).toBeDisabled()
  })
})
