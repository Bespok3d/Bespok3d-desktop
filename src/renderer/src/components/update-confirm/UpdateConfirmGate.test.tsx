// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeIndexEntry, makePrinter } from '../../test/fixtures'
import { makeT } from '../../i18n'
import { UpdateConfirmGate } from './UpdateConfirmGate'

const en = makeT('en')
const PRINTER = makePrinter({ installedIds: ['camera'], installedVersions: { camera: '1.0.0' } })
const CAMERA_ENTRY = makeIndexEntry({
  name: 'camera', title: 'Camera', version: '2.0.0',
  config: [{ key: 'CAMERA_FREEZE_RECOVERY', label: 'Freeze recovery', type: 'text', required: true }],
})
const PENDING = { printerId: PRINTER.id, plan: { updates: [{ pluginId: 'camera', vars: {} }], migrations: [] } }

function renderGate(printerValues: Record<string, string> | null) {
  const onConfirm = vi.fn()
  const pluginConfig = vi.fn().mockResolvedValue(printerValues)
  const rendered = setup(
    <UpdateConfirmGate pending={PENDING} printers={[PRINTER]} onConfirm={onConfirm} onCancel={vi.fn()} />,
    { withCatalog: true, catalog: [CAMERA_ENTRY], b3d: { store: { pluginConfig } } },
  )

  return { onConfirm, ...rendered }
}

describe('UpdateConfirmGate', () => {
  it('asks for a required value nobody gave, and sends the update with it', async () => {
    const { user, onConfirm } = renderGate(null)
    await user.click(await screen.findByRole('button', { name: en('store.update_confirm.confirm') }))
    await user.type(await screen.findByRole('textbox'), '1')
    await user.click(screen.getByRole('button', { name: en('batch_config.update', { count: 1 }) }))
    expect(onConfirm).toHaveBeenCalledWith({ updates: [{ pluginId: 'camera', vars: { CAMERA_FREEZE_RECOVERY: '1' } }], migrations: [] })
  })

  it('sends the update at once when the printer already has the value', async () => {
    const { user, onConfirm } = renderGate({ CAMERA_FREEZE_RECOVERY: '1' })
    await user.click(await screen.findByRole('button', { name: en('store.update_confirm.confirm') }))
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalledWith(PENDING.plan))
    expect(screen.queryByText(en('batch_config.update_body'))).not.toBeInTheDocument()
  })

  // The leaving plugin's value is the user's own: carried before the step, it is not asked again, and
  // nothing is left to carry when the batch runs that could overwrite a value typed in the step.
  it('carries a takeover\'s setting from the leaving plugin instead of asking for it', async () => {
    const takeover = { migratingPluginId: 'old-camera', comingOffThePrinter: true, arrivingSpecs: [{ pluginId: 'camera' }], settingsToCarry: { camera: ['CAMERA_FREEZE_RECOVERY'] } }
    const pending = { printerId: PRINTER.id, plan: { updates: [], migrations: [takeover] } }
    const pluginConfig = vi.fn((_printerId: string, pluginId: string) => Promise.resolve(pluginId === 'old-camera' ? { CAMERA_FREEZE_RECOVERY: '1' } : null))
    const onConfirm = vi.fn()
    const { user } = setup(
      <UpdateConfirmGate pending={pending} printers={[PRINTER]} onConfirm={onConfirm} onCancel={vi.fn()} />,
      { withCatalog: true, catalog: [CAMERA_ENTRY], b3d: { store: { pluginConfig } } },
    )
    await user.click(await screen.findByRole('button', { name: en('store.update_confirm.confirm') }))
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled())
    const sentMigration = onConfirm.mock.calls[0][0].migrations[0]
    expect(sentMigration.arrivingSpecs).toEqual([{ pluginId: 'camera', vars: { CAMERA_FREEZE_RECOVERY: '1' } }])
    expect(sentMigration.settingsToCarry).toBeUndefined()
  })

  it('brings the good news about a new optional setting before the update', async () => {
    const withNewOption = makeIndexEntry({
      ...CAMERA_ENTRY,
      config: [...(CAMERA_ENTRY.config ?? []), { key: 'NOTIFY_URL', label: 'Notify address', type: 'text', default: 'http://notify.local' }],
    })
    const { user } = setup(
      <UpdateConfirmGate pending={PENDING} printers={[PRINTER]} onConfirm={vi.fn()} onCancel={vi.fn()} />,
      { withCatalog: true, catalog: [withNewOption], b3d: { store: { pluginConfig: vi.fn().mockResolvedValue({ CAMERA_FREEZE_RECOVERY: '1' }) } } },
    )
    await user.click(await screen.findByRole('button', { name: en('store.update_confirm.confirm') }))
    expect(await screen.findByRole('note')).toHaveTextContent(en('store.new_settings_title'))
    expect(screen.getByRole('note')).toHaveTextContent('New options: Notify address.')
  })
})

// Main reads the printer again as the batch goes out; a default the step only showed would replace the
// value saved there if that read gets through.
describe('UpdateConfirmGate when the printer would not say the settings it keeps', () => {
  it('sends only the values the user typed, not the defaults the step showed', async () => {
    const withDefaultedSetting = makeIndexEntry({
      ...CAMERA_ENTRY,
      config: [...(CAMERA_ENTRY.config ?? []), { key: 'CAMERA_MODE', label: 'Mode', type: 'text', required: true, default: 'auto' }],
    })
    const onConfirm = vi.fn()
    const { user } = setup(
      <UpdateConfirmGate pending={PENDING} printers={[PRINTER]} onConfirm={onConfirm} onCancel={vi.fn()} />,
      { withCatalog: true, catalog: [withDefaultedSetting], b3d: { store: { pluginConfig: vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED')) } } },
    )
    await user.click(await screen.findByRole('button', { name: en('store.update_confirm.confirm') }))
    await screen.findByDisplayValue('auto')
    await user.type(screen.getByDisplayValue(''), '1')
    await user.click(screen.getByRole('button', { name: en('batch_config.update', { count: 1 }) }))
    expect(onConfirm).toHaveBeenCalledWith({ updates: [{ pluginId: 'camera', vars: { CAMERA_FREEZE_RECOVERY: '1' } }], migrations: [] })
  })
})
