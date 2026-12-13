// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import type { MergedEntry } from '../registry/model'
import { declaredDefaults } from './declared-defaults'

function entryWith(declared: Partial<MergedEntry>): MergedEntry {
  return { name: 'camera-hw-accel', version: '0.1.0', trust: 'project', signer: null, registry_url: '/registry/index.json', ...declared } as MergedEntry
}

describe('declaredDefaults', () => {
  it('writes a toggle default as the text the daemon writes', () => {
    const entry = entryWith({ config: [{ key: 'CAMERA_FREEZE_RECOVERY', type: 'toggle', default: true }] } as Partial<MergedEntry>)

    expect(declaredDefaults(entry, '')).toEqual({ CAMERA_FREEZE_RECOVERY: 'true' })
  })

  it('fills a required setting from its default, as the store form starts it', () => {
    const entry = entryWith({
      config: [{ key: 'IDLE_TIMEOUT_SECONDS', type: 'number', default: '7200' }],
      requires: { variables: [{ name: 'IDLE_TIMEOUT_SECONDS', required: true }] },
    } as Partial<MergedEntry>)

    expect(declaredDefaults(entry, '')).toEqual({ IDLE_TIMEOUT_SECONDS: '7200' })
  })

  it('leaves a required setting with no default for the user to give', () => {
    const entry = entryWith({
      config: [{ key: 'APPRISE_URL', type: 'text' }],
      requires: { variables: [{ name: 'APPRISE_URL', required: true }] },
    } as Partial<MergedEntry>)

    expect(declaredDefaults(entry, '')).toEqual({})
  })

  it('keeps the camera toggle default as the manifest writes it', () => {
    const entry = entryWith({ config: [{ key: 'CAMERA_FREEZE_RECOVERY', type: 'toggle', onValue: '1', offValue: '0', default: '1' }] } as Partial<MergedEntry>)

    expect(declaredDefaults(entry, '')).toEqual({ CAMERA_FREEZE_RECOVERY: '1' })
  })

  it('lets a declared variable default win over the config field default', () => {
    const entry = entryWith({
      config: [{ key: 'PORT', type: 'text', default: '7125' }],
      requires: { variables: [{ name: 'PORT', default: 8080 }] },
    } as Partial<MergedEntry>)

    expect(declaredDefaults(entry, '')).toEqual({ PORT: '8080' })
  })

  it('skips a field without a default and a config that is not a list', () => {
    expect(declaredDefaults(entryWith({ config: [{ key: 'PORT', type: 'text' }] } as Partial<MergedEntry>), '')).toEqual({})
    expect(declaredDefaults(entryWith({ config: 'broken' } as unknown as Partial<MergedEntry>), '')).toEqual({})
  })
})

describe('declaredDefaults with a null default', () => {
  it('reads a null default as no default, so the config field default stands as the daemon keeps it', () => {
    const entry = entryWith({
      config: [{ key: 'PORT', type: 'text', default: '7125' }, { key: 'HOST', type: 'text', default: null }],
      requires: { variables: [{ name: 'PORT', default: null }] },
    } as Partial<MergedEntry>)

    expect(declaredDefaults(entry, '')).toEqual({ PORT: '7125' })
  })
})

describe('declaredDefaults with a default a config file cannot hold', () => {
  it('reads a list default as no default, so the config field default stands as the printer keeps it', () => {
    const entry = entryWith({
      config: [{ key: 'EVENTS', type: 'text', default: 'complete' }, { key: 'TAGS', type: 'text', default: ['a', 'b'] }],
      requires: { variables: [{ name: 'EVENTS', default: ['complete', 'error'] }] },
    } as unknown as Partial<MergedEntry>)

    expect(declaredDefaults(entry, '')).toEqual({ EVENTS: 'complete' })
  })
})

describe('declaredDefaults with the printer name', () => {
  it('starts a setting that asks for the printer name from the name this computer gave the printer', () => {
    const entry = entryWith({
      config: [{ key: 'SPOOLMAN_LOCATION', type: 'text', default: '', defaultFrom: 'printer-name' }],
      requires: { variables: [{ name: 'SPOOLMAN_LOCATION', default: '' }] },
    } as Partial<MergedEntry>)

    expect(declaredDefaults(entry, 'unU1')).toEqual({ SPOOLMAN_LOCATION: 'unU1' })
  })

  it('keeps the fixed default when the printer has no name', () => {
    const entry = entryWith({ config: [{ key: 'LOCATION', type: 'text', default: 'Shelf', defaultFrom: 'printer-name' }] } as Partial<MergedEntry>)

    expect(declaredDefaults(entry, '')).toEqual({ LOCATION: 'Shelf' })
  })

  it('fills a required setting with the printer name, since the name is a real value', () => {
    const entry = entryWith({
      config: [{ key: 'LOCATION', type: 'text', defaultFrom: 'printer-name' }],
      requires: { variables: [{ name: 'LOCATION', required: true }] },
    } as Partial<MergedEntry>)

    expect(declaredDefaults(entry, 'unU1')).toEqual({ LOCATION: 'unU1' })
  })

  it('makes a hostname setting from the printer name and the suffix', () => {
    const entry = entryWith({
      config: [{ key: 'TS_HOSTNAME', type: 'hostname', default: 'bespok3d-printer', defaultFrom: 'printer-name', defaultSuffix: '-printer' }],
    } as Partial<MergedEntry>)

    expect(declaredDefaults(entry, 'unU1')).toEqual({ TS_HOSTNAME: 'unu1-printer' })
  })

  it('keeps the fixed hostname when the printer name has nothing a hostname can hold', () => {
    const entry = entryWith({
      config: [{ key: 'TS_HOSTNAME', type: 'hostname', default: 'bespok3d-printer', defaultFrom: 'printer-name', defaultSuffix: '-printer' }],
    } as Partial<MergedEntry>)

    expect(declaredDefaults(entry, '!!!')).toEqual({ TS_HOSTNAME: 'bespok3d-printer' })
  })
})
