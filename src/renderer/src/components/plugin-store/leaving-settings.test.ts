// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { makePlugin } from '../../test/fixtures'
import type { PluginConfigField } from '../../data/plugin-config'
import { carriesNoSettings, settingsToCarry, withLeavingSettings } from './leaving-settings'

function toggle(key: string): PluginConfigField {
  return { key, label: key, type: 'select', scope: 'printer', options: ['off', 'on'], default: 'off' }
}

const TOOLS = makePlugin({ id: 'spools-and-tools', config: [toggle('AFC_TOOLMAP_ASK'), toggle('AFC_TOOLMAP_FEED')] })

describe('the settings a plugin taking over may get from the plugin it replaces', () => {
  it('names every setting that would fall back to its default', () => {
    const specs = [{ pluginId: 'spools-and-tools', vars: { AFC_TOOLMAP_ASK: 'off', AFC_TOOLMAP_FEED: 'off' } }]

    expect(settingsToCarry([TOOLS], specs, {})).toEqual({ 'spools-and-tools': ['AFC_TOOLMAP_ASK', 'AFC_TOOLMAP_FEED'] })
  })

  it('leaves out a setting the user saved in the app, even when it equals the default', () => {
    const specs = [{ pluginId: 'spools-and-tools', vars: { AFC_TOOLMAP_ASK: 'off', AFC_TOOLMAP_FEED: 'off' } }]

    expect(settingsToCarry([TOOLS], specs, { AFC_TOOLMAP_ASK: 'off' })).toEqual({ 'spools-and-tools': ['AFC_TOOLMAP_FEED'] })
  })

  it('leaves out a setting the user typed in the install form', () => {
    const specs = [{ pluginId: 'spools-and-tools', vars: { AFC_TOOLMAP_ASK: 'on', AFC_TOOLMAP_FEED: 'off' } }]

    expect(settingsToCarry([TOOLS], specs, {})).toEqual({ 'spools-and-tools': ['AFC_TOOLMAP_FEED'] })
  })

  it('leaves out a setting the user confirmed in the install form at its default value', () => {
    const specs = [{ pluginId: 'spools-and-tools', vars: { AFC_TOOLMAP_ASK: 'off', AFC_TOOLMAP_FEED: 'off' } }]

    expect(settingsToCarry([TOOLS], specs, {}, { 'spools-and-tools': { AFC_TOOLMAP_ASK: 'off' } })).toEqual({ 'spools-and-tools': ['AFC_TOOLMAP_FEED'] })
  })

  it('names a toggle and a select with no default left as the install form shows them', () => {
    const notify: PluginConfigField = { key: 'NOTIFY', label: 'Notify', type: 'toggle', scope: 'printer' }
    const lane: PluginConfigField = { key: 'LANE', label: 'Lane', type: 'select', scope: 'printer', options: ['left', 'right'] }
    const shelf = makePlugin({ id: 'shelf', config: [notify, lane] })
    const specs = [{ pluginId: 'shelf', vars: { NOTIFY: 'false', LANE: 'left' } }]

    expect(settingsToCarry([shelf], specs, {})).toEqual({ shelf: ['NOTIFY', 'LANE'] })
  })

  it('has nothing to carry for a plugin with no settings', () => {
    const carry = settingsToCarry([makePlugin({ id: 'plain' })], [{ pluginId: 'plain' }], {})

    expect(carriesNoSettings(carry)).toBe(true)
  })
})

describe('putting the leaving plugin\'s values into the arriving plugins', () => {
  const carry = { 'spools-and-tools': ['AFC_TOOLMAP_ASK', 'AFC_TOOLMAP_FEED'] }

  it('sends the value the leaving plugin runs in place of the default', () => {
    const specs = [{ pluginId: 'spools-and-tools', vars: { AFC_TOOLMAP_ASK: 'off', AFC_TOOLMAP_FEED: 'off' } }]

    expect(withLeavingSettings(specs, carry, { AFC_TOOLMAP_ASK: 'on', AFC_TOOLMAP_FEED: 'on' }))
      .toEqual([{ pluginId: 'spools-and-tools', vars: { AFC_TOOLMAP_ASK: 'on', AFC_TOOLMAP_FEED: 'on' } }])
  })

  it('never sends a setting the arriving plugin does not declare', () => {
    const specs = [{ pluginId: 'spools-and-tools', vars: { AFC_TOOLMAP_ASK: 'off' } }]

    expect(withLeavingSettings(specs, { 'spools-and-tools': ['AFC_TOOLMAP_ASK'] }, { AFC_TOOLMAP_ASK: 'on', LANE_DISTANCE: '120' }))
      .toEqual([{ pluginId: 'spools-and-tools', vars: { AFC_TOOLMAP_ASK: 'on' } }])
  })

  it('keeps the default when the leaving plugin runs no value for it', () => {
    const specs = [{ pluginId: 'spools-and-tools', vars: { AFC_TOOLMAP_ASK: 'off' } }]

    expect(withLeavingSettings(specs, carry, { AFC_TOOLMAP_ASK: '' })).toEqual(specs)
  })
})
