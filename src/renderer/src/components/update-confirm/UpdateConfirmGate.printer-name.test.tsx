// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
// An update that asks for a new setting starting from the printer's name offers the name of the
// printer being updated, as the store form does.
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeIndexEntry, makePrinter } from '../../test/fixtures'
import { makeT } from '../../i18n'
import { UpdateConfirmGate } from './UpdateConfirmGate'

const english = makeT('en')
const PRINTER = makePrinter({ nick: 'unU1', installedIds: ['spools'], installedVersions: { spools: '1.0.0' } })
const SPOOLS_ENTRY = makeIndexEntry({
  name: 'spools', title: 'Spools', version: '2.0.0',
  config: [{ key: 'LOCATION', label: 'Location', type: 'text', required: true, defaultFrom: 'printer-name' }],
})
const PENDING = { printerId: PRINTER.id, plan: { updates: [{ pluginId: 'spools', vars: {} }], migrations: [] } }

describe('UpdateConfirmGate with a setting that starts from the printer name', () => {
  it('offers the name of the printer being updated and sends it', async () => {
    const onConfirm = vi.fn()
    const { user } = setup(
      <UpdateConfirmGate pending={PENDING} printers={[PRINTER]} onConfirm={onConfirm} onCancel={vi.fn()} />,
      { withCatalog: true, catalog: [SPOOLS_ENTRY], b3d: { store: { pluginConfig: vi.fn().mockResolvedValue({}) } } },
    )
    await user.click(await screen.findByRole('button', { name: english('store.update_confirm.confirm') }))
    expect(await screen.findByDisplayValue('unU1')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: english('batch_config.update', { count: 1 }) }))

    expect(onConfirm).toHaveBeenCalledWith({ updates: [{ pluginId: 'spools', vars: { LOCATION: 'unU1' } }], migrations: [] })
  })

  it('asks nothing of a printer that gave no values, because main sends the printer name itself', async () => {
    const onConfirm = vi.fn()
    const { user } = setup(
      <UpdateConfirmGate pending={PENDING} printers={[PRINTER]} onConfirm={onConfirm} onCancel={vi.fn()} />,
      { withCatalog: true, catalog: [SPOOLS_ENTRY], b3d: { store: { pluginConfig: vi.fn().mockResolvedValue(null) } } },
    )
    await user.click(await screen.findByRole('button', { name: english('store.update_confirm.confirm') }))

    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalledWith({ updates: [{ pluginId: 'spools', vars: {} }], migrations: [] }))
  })
})
