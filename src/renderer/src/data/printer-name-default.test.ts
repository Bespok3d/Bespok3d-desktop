// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { makePlugin } from '../test/fixtures'
import { pluginInstallVars } from '../components/plugin-store/update-all'
import { pluginWithPrinterName, pluginsWithPrinterName } from './printer-name-default'
import { withExplicitScope } from './plugin-config'

const LOCATION_FIELD = { key: 'LOCATION', label: 'Location', type: 'text' as const, scope: 'printer' as const, default: 'Shelf', defaultFrom: 'printer-name' as const }
const HOSTNAME_FIELD = { key: 'TS_HOSTNAME', label: 'Hostname', type: 'hostname' as const, scope: 'printer' as const, default: 'bespok3d-printer', defaultFrom: 'printer-name' as const, defaultSuffix: '-printer' }
const PORT_FIELD = { key: 'PORT', label: 'Port', type: 'number' as const, scope: 'printer' as const, default: '8080' }

describe('pluginWithPrinterName', () => {
  it('starts a setting that asks for it from the printer name', () => {
    const plugin = pluginWithPrinterName(makePlugin({ config: [LOCATION_FIELD] }), 'unU1')

    expect(plugin.config?.[0].default).toBe('unU1')
  })

  it('leaves every other setting on its own default', () => {
    const plugin = pluginWithPrinterName(makePlugin({ config: [PORT_FIELD] }), 'unU1')

    expect(plugin.config?.[0].default).toBe('8080')
  })

  it('keeps the manifest default with no printer or a printer without a name', () => {
    expect(pluginWithPrinterName(makePlugin({ config: [LOCATION_FIELD] }), undefined).config?.[0].default).toBe('Shelf')
    expect(pluginWithPrinterName(makePlugin({ config: [LOCATION_FIELD] }), '').config?.[0].default).toBe('Shelf')
  })

  it('keeps the name the user saved over the printer name when installing', () => {
    const plugin = pluginWithPrinterName(makePlugin({ config: [LOCATION_FIELD] }), 'unU1')

    expect(pluginInstallVars(plugin, {})).toEqual({ LOCATION: 'unU1' })
    expect(pluginInstallVars(plugin, { LOCATION: 'Garage' })).toEqual({ LOCATION: 'Garage' })
  })
})

describe('pluginWithPrinterName for a hostname', () => {
  it('starts from the printer name with the suffix, as a hostname', () => {
    const plugin = pluginWithPrinterName(makePlugin({ config: [HOSTNAME_FIELD] }), 'unU1')

    expect(plugin.config?.[0].default).toBe('unu1-printer')
  })

  it('keeps the manifest default when the printer name has nothing a hostname can hold', () => {
    const plugin = pluginWithPrinterName(makePlugin({ config: [HOSTNAME_FIELD] }), '!!!')

    expect(plugin.config?.[0].default).toBe('bespok3d-printer')
  })
})

describe('pluginsWithPrinterName', () => {
  it('gives every listed plugin the printer name', () => {
    const plugins = pluginsWithPrinterName([makePlugin({ id: 'one', config: [LOCATION_FIELD] }), makePlugin({ id: 'two' })], 'unU1')

    expect(plugins.map((plugin) => plugin.config?.[0]?.default)).toEqual(['unU1', undefined])
  })
})

describe('the scope of a setting that starts from the printer name', () => {
  it('is one value per printer when the manifest names no scope', () => {
    expect(withExplicitScope({ key: 'LOCATION', label: 'Location', type: 'text', defaultFrom: 'printer-name' }).scope).toBe('printer')
  })

  it('stays the scope the manifest names', () => {
    expect(withExplicitScope({ key: 'LOCATION', label: 'Location', type: 'text', scope: 'global', defaultFrom: 'printer-name' }).scope).toBe('global')
  })
})
