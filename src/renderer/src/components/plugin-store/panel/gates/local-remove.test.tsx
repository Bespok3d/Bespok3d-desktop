// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../../test/harness'
import { makePlugin } from '../../../../test/fixtures'
import { PanelGates, useLocalRemove } from './index'

const plugin = makePlugin({ id: 'webcam-usb', name: 'webcam-usb', title: 'USB Camera' })
const IDLE_OPS = { phase: 'idle' } as never
const NO_GATES = { showDaemonGate: false, showCascadeGate: false } as never

function SideloadedRemoval() {
  const localRemove = useLocalRemove(plugin.id, vi.fn())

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
