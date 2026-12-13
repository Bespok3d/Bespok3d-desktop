// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { nextAutoUpdate, autoUpdateJobKey } from './auto-update-queue'
import type { Plugin } from '../../data/types'
import type { AutoUpdateQueueInputs } from './auto-update-queue'
import { pluginAt, printerRunning, ALL_CHANNELS, REGISTRY_URL } from './autoUpdateFixtures'

function inputs(overrides: Partial<AutoUpdateQueueInputs> = {}): AutoUpdateQueueInputs {
  return {
    printers: [printerRunning({ wled: '1.0.0' })], plugins: [pluginAt('wled', '2.0.0')], optedInIds: ['wled'],
    ceilingFor: ALL_CHANNELS.ceilingFor, disabledChannels: [], savedVarsFor: () => ({}),
    printStates: { 'printer-1': 'idle' }, attemptedKeys: new Set(), ...overrides,
  }
}

describe('nextAutoUpdate', () => {
  it('picks an opted-in plugin that has a newer build, with the spec the store would send', () => {
    expect(nextAutoUpdate(inputs())).toEqual({
      printerId: 'printer-1', pluginId: 'wled', version: '2.0.0',
      spec: { pluginId: 'wled', vars: {}, depIds: [], sourceUrl: REGISTRY_URL, channel: 'stable' },
    })
  })

  it('skips a plugin the user did not opt in', () => {
    expect(nextAutoUpdate(inputs({ optedInIds: ['afc'] }))).toBeNull()
    expect(nextAutoUpdate(inputs({ optedInIds: [] }))).toBeNull()
  })

  it('skips a plugin already on the newest build', () => {
    expect(nextAutoUpdate(inputs({ printers: [printerRunning({ wled: '2.0.0' })] }))).toBeNull()
  })

  it('waits for a printer that is printing or has not reported', () => {
    expect(nextAutoUpdate(inputs({ printStates: { 'printer-1': 'printing' } }))).toBeNull()
    expect(nextAutoUpdate(inputs({ printStates: {} }))).toBeNull()
  })

  it('leaves a printer that is not managed alone', () => {
    expect(nextAutoUpdate(inputs({ printers: [printerRunning({ wled: '1.0.0' }, { status: 'offline' })] }))).toBeNull()
  })

  it('never picks the same plugin and version twice', () => {
    const attemptedKeys = new Set([autoUpdateJobKey({ printerId: 'printer-1', pluginId: 'wled', version: '2.0.0' })])

    expect(nextAutoUpdate(inputs({ attemptedKeys }))).toBeNull()
  })

  it('passes the plugin settings saved for that printer', () => {
    const plugin = { ...pluginAt('wled', '2.0.0'), config: [{ key: 'port', label: 'Port', type: 'text', scope: 'printer' }] } as Plugin
    const job = nextAutoUpdate(inputs({ plugins: [plugin], savedVarsFor: () => ({ port: '8080' }) }))

    expect(job?.spec.vars).toEqual({ port: '8080' })
  })

  it('takes a printer that is ready when another is printing', () => {
    const idle = printerRunning({ wled: '1.0.0' }, { id: 'printer-2' })
    const job = nextAutoUpdate(inputs({ printers: [printerRunning({ wled: '1.0.0' }), idle], printStates: { 'printer-1': 'printing', 'printer-2': 'idle' } }))

    expect(job?.printerId).toBe('printer-2')
  })
})
