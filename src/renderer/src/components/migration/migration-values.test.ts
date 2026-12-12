// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
// A change of shape asks for a required setting of a plugin taking over before it runs, and a setting
// the leaving plugin hands over is not asked again.
import { describe, it, expect, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { installB3d } from '../../test/b3d-mock'
import { makePlugin } from '../../test/fixtures'
import type { PluginMigration } from '../plugin-store/migrations'
import { useMigrationValues } from './migration-values'

const PRINTER_ID = 'printer-0001'
const SERVER_FIELD = { key: 'SERVER', label: 'Server', type: 'text' as const, scope: 'global' as const, required: true }
const ARRIVING = makePlugin({ id: 'spool-sync', config: [SERVER_FIELD] })
const TAKEOVER: PluginMigration = { migratingPluginId: 'spool-legacy', comingOffThePrinter: true, arrivingSpecs: [{ pluginId: 'spool-sync' }] }

function printerHolding(leavingValues: Record<string, string>) {
  return vi.fn((_printerId: string, pluginId: string) => Promise.resolve(pluginId === 'spool-legacy' ? { vars: leavingValues } : null))
}

describe('useMigrationValues', () => {
  it('asks for a required setting nobody gave and sends the change with it', async () => {
    installB3d({ store: { pluginConfig: printerHolding({}) } })
    const onMigrate = vi.fn()
    const { result } = renderHook(() => useMigrationValues([ARRIVING], onMigrate))

    act(() => result.current.startTheMove(PRINTER_ID, TAKEOVER))
    await waitFor(() => expect(result.current.capture?.plugins.map((plugin) => plugin.id)).toEqual(['spool-sync']))
    expect(onMigrate).not.toHaveBeenCalled()
    act(() => result.current.confirmCaptured({ 'spool-sync': { SERVER: 'spoolman.local' } }))
    expect(onMigrate).toHaveBeenCalledWith(PRINTER_ID, expect.objectContaining({ arrivingSpecs: [{ pluginId: 'spool-sync', vars: { SERVER: 'spoolman.local' } }] }))
  })

  it('sends the change at once with the value the leaving plugin hands over', async () => {
    installB3d({ store: { pluginConfig: printerHolding({ SERVER: 'kept.local' }) } })
    const onMigrate = vi.fn()
    const { result } = renderHook(() => useMigrationValues([ARRIVING], onMigrate))

    act(() => result.current.startTheMove(PRINTER_ID, { ...TAKEOVER, settingsToCarry: { 'spool-sync': ['SERVER'] } }))
    await waitFor(() => expect(onMigrate).toHaveBeenCalled())
    expect(result.current.capture).toBeNull()
    expect(onMigrate.mock.calls[0][1].arrivingSpecs).toEqual([{ pluginId: 'spool-sync', vars: { SERVER: 'kept.local' } }])
  })
})
