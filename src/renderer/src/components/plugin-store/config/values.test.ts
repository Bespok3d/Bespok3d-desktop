// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import type { PluginConfigField } from '../../../data/types'
import { askableSettings, configComplete, initialConfigValues, missingRequiredFields, newOptionalSettings, userGivenValues } from './values'

// A manifest is JSON and the printer reports its saved vars as JSON, so a `number` field's default
// and its reported value both arrive as a real number however the declared string type reads. These
// fixtures are parsed rather than written out so they stay as untyped as the wire is: that gap is
// the bug, and a hand-typed fixture would hide it.
const MANIFEST_FIELDS: PluginConfigField[] = JSON.parse(`[
  { "key": "listen_port", "label": "Listen port", "type": "number", "scope": "global",
    "required": true, "default": 7125 },
  { "key": "spoolman_url", "label": "Spoolman address", "type": "text", "scope": "global",
    "required": true }
]`)

const REPORTED_VARS: Record<string, string> = JSON.parse(
  '{ "listen_port": 8080, "spoolman_url": "http://spoolman.example:7912" }',
)

describe('a setting the manifest declares as a number', () => {
  it('lets the settings screen offer Install instead of throwing', () => {
    const values = initialConfigValues(MANIFEST_FIELDS, { spoolman_url: 'http://spoolman.example:7912' })

    expect(values.listen_port).toBe('7125')
    expect(configComplete(MANIFEST_FIELDS, values)).toBe(true)
    expect(missingRequiredFields(MANIFEST_FIELDS, values)).toEqual([])
  })

  it('still names a required setting that is left empty', () => {
    const values = initialConfigValues(MANIFEST_FIELDS, undefined)

    expect(configComplete(MANIFEST_FIELDS, values)).toBe(false)
    expect(missingRequiredFields(MANIFEST_FIELDS, values)).toEqual(['Spoolman address'])
  })

  it('reopens reconfigure on the number the printer reports', () => {
    const values = initialConfigValues(MANIFEST_FIELDS, REPORTED_VARS)

    expect(values.listen_port).toBe('8080')
    expect(configComplete(MANIFEST_FIELDS, values)).toBe(true)
  })
})

describe('userGivenValues', () => {
  const seed = { SPOOLMAN_SERVER: 'localhost', SPOOLMAN_PORT: '7912' }

  it('leaves out a value the form only shows as its default', () => {
    expect(userGivenValues(seed, seed, {})).toEqual({})
  })

  it('keeps a value the user saved, even when it equals the default', () => {
    expect(userGivenValues(seed, seed, { SPOOLMAN_PORT: '7912' })).toEqual({ SPOOLMAN_PORT: '7912' })
  })

  it('keeps a value the user changed in the form', () => {
    expect(userGivenValues({ ...seed, SPOOLMAN_SERVER: 'spoolman.example' }, seed, {})).toEqual({ SPOOLMAN_SERVER: 'spoolman.example' })
  })

  it('sends a setting the update brings, even left at what the form showed', () => {
    expect(userGivenValues(seed, seed, {}, ['SPOOLMAN_PORT'])).toEqual({ SPOOLMAN_PORT: '7912' })
  })
})

describe('the settings an install shows', () => {
  const required: PluginConfigField = { key: 'SERVER', label: 'Server', type: 'text', scope: 'global', required: true }
  const withDefault: PluginConfigField = { key: 'PORT', label: 'Port', type: 'number', scope: 'global', default: '7912' }
  const fixed: PluginConfigField = { key: 'MODE', label: 'Mode', type: 'text', scope: 'global', userEditable: false }

  it('shows every setting the user may set, a defaulted one too, never a fixed one', () => {
    expect(askableSettings([required, withDefault, fixed])).toEqual([required, withDefault])
  })

  it('shows nothing for a plugin without settings', () => {
    expect(askableSettings(undefined)).toEqual([])
  })

  it('names as new options only the settings an update does not require', () => {
    expect(newOptionalSettings([required, withDefault])).toEqual([withDefault])
  })
})
